using CourseBridge.Api.Auth;
using CourseBridge.Api.Contracts;
using CourseBridge.Api.Services;
using CourseBridge.Domain.Enums;
using CourseBridge.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Stripe;
using Stripe.Checkout;

namespace CourseBridge.Api.Controllers;

/// <summary>
/// Taking money for a course, through Stripe Checkout.
///
/// Hosted Checkout rather than a card form of our own: Stripe's page handles 3-D Secure,
/// wallets and regional rules, and no card detail ever touches this server, which keeps
/// the PCI surface to almost nothing.
///
/// The enrolment is created by the <see cref="Webhook"/>, never by the browser coming
/// back. A student can close the tab the moment they pay, and a redirect URL is
/// something anyone can type - neither is evidence that money moved.
/// </summary>
[ApiController]
[Route("api/payments")]
public class PaymentsController(
    CourseBridgeDbContext db,
    Discounts discounts,
    Enrolments enrolments,
    IOptions<StripeOptions> options,
    ILogger<PaymentsController> logger) : ControllerBase
{
    private readonly StripeOptions _stripe = options.Value;

    /// <summary>
    /// Starts a checkout for one course and hands back the URL to send the browser to.
    ///
    /// The price is computed here, from the course and the code, and never read from the
    /// request - otherwise a crafted call could buy a diploma for a penny.
    /// </summary>
    [HttpPost("checkout/{courseId:guid}")]
    [Authorize]
    public async Task<ActionResult<CheckoutSessionDto>> Checkout(
        Guid courseId, CheckoutRequest? request, CancellationToken ct)
    {
        var userId = User.UserId();
        var course = await db.Courses.Include(c => c.Lessons)
            .FirstOrDefaultAsync(c => c.Id == courseId, ct);

        if (course is null || !course.IsPublished)
            return NotFound(new ApiError("course_not_found", "That course is not available."));

        if (course.CreatorId == userId)
            return BadRequest(new ApiError("own_course", "You cannot enrol in your own course."));

        if (!course.IsFree && !User.Has(Permission.EnrollInPaidCourse)) return Forbid();

        if (await db.Enrollments.AnyAsync(e => e.CourseId == courseId && e.StudentId == userId, ct))
            return BadRequest(new ApiError("already_enrolled", "You are already enrolled in this course."));

        var outcome = await discounts.EvaluateAsync(request?.DiscountCode, course, ct);
        if (outcome.Error is not null && !string.IsNullOrWhiteSpace(request?.DiscountCode))
            return BadRequest(new ApiError("discount_invalid", outcome.Error));

        var total = course.IsFree ? 0m : Math.Max(0m, course.Price - outcome.AmountOff);

        // Nothing to charge: a free course, or a code that covered the whole price.
        // Sending someone to Stripe to pay zero would only be a dead end.
        if (total <= 0 || !_stripe.Configured)
        {
            if (!_stripe.Configured && total > 0)
            {
                logger.LogWarning(
                    "Enrolling {User} in paid course {Course} without payment: Stripe is not configured.",
                    userId, courseId);
            }

            var free = await enrolments.EnrolAsync(userId, course, request?.DiscountCode, null, ct);
            var firstLesson = course.Lessons.OrderBy(l => l.Position).FirstOrDefault();
            return Ok(new CheckoutSessionDto(null, true, free.Enrollment.CompletedAt is null ? firstLesson?.Id : null));
        }

        StripeConfiguration.ApiKey = _stripe.SecretKey;

        // Read rather than taken from a claim: the token may predate an email change,
        // and this address is where the receipt goes.
        var email = await db.Users.Where(u => u.Id == userId).Select(u => u.Email).FirstOrDefaultAsync(ct);

        var options = new SessionCreateOptions
        {
            Mode = "payment",
            // Prefilled so the receipt reaches them, and so Stripe can match a returning
            // customer rather than treating every purchase as a stranger.
            CustomerEmail = email,
            ClientReferenceId = userId.ToString(),
            LineItems =
            [
                new SessionLineItemOptions
                {
                    Quantity = 1,
                    PriceData = new SessionLineItemPriceDataOptions
                    {
                        Currency = course.Currency.ToLowerInvariant(),
                        // Stripe counts in the smallest unit, so euros become cents.
                        UnitAmount = (long)Math.Round(total * 100m, MidpointRounding.AwayFromZero),
                        ProductData = new SessionLineItemPriceDataProductDataOptions
                        {
                            Name = course.Title,
                            Description = course.Summary,
                        },
                    },
                },
            ],
            // Everything the webhook needs to finish the job. Held by Stripe rather than
            // in a table of our own, so a half-finished checkout leaves nothing behind.
            Metadata = new Dictionary<string, string>
            {
                ["courseId"] = course.Id.ToString(),
                ["userId"] = userId.ToString(),
                ["discountCode"] = outcome.Code?.Code ?? string.Empty,
            },
            SuccessUrl = $"{_stripe.ReturnBaseUrl}/app/courses/{course.Id}?checkout=success",
            CancelUrl = $"{_stripe.ReturnBaseUrl}/app/courses/{course.Id}?checkout=cancelled",
        };

        try
        {
            var session = await new SessionService().CreateAsync(options, cancellationToken: ct);
            return Ok(new CheckoutSessionDto(session.Url, false, null));
        }
        catch (StripeException ex)
        {
            logger.LogError(ex, "Could not start checkout for course {Course}", courseId);
            return StatusCode(StatusCodes.Status502BadGateway,
                new ApiError("checkout_failed", "Payment could not be started. Please try again."));
        }
    }

    /// <summary>
    /// Stripe telling us what happened. The only thing that creates a paid enrolment.
    ///
    /// Anonymous by necessity - Stripe has no session with us - so the signature is what
    /// authenticates it. Without that check anyone could POST a completed-payment event
    /// and enrol themselves for nothing, which is why an unverifiable body is rejected
    /// rather than parsed.
    /// </summary>
    [HttpPost("webhook")]
    [AllowAnonymous]
    public async Task<IActionResult> Webhook(CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(_stripe.WebhookSecret))
        {
            logger.LogError("A Stripe webhook arrived but no signing secret is configured.");
            return StatusCode(StatusCodes.Status503ServiceUnavailable);
        }

        // Checked before parsing: the library dereferences this header without
        // guarding, so a request with no signature at all would otherwise come back as
        // a 500 - and Stripe treats a 5xx as "try again later", for days.
        var signature = Request.Headers["Stripe-Signature"].ToString();
        if (string.IsNullOrEmpty(signature))
        {
            logger.LogWarning("Rejected an unsigned request to the Stripe webhook");
            return BadRequest();
        }

        using var reader = new StreamReader(Request.Body);
        var payload = await reader.ReadToEndAsync(ct);

        Event stripeEvent;
        try
        {
            // throwOnApiVersionMismatch: false deliberately. A Stripe account's API
            // version is a dashboard setting, set independently of this library's
            // version, so the default would reject every webhook from an account that
            // is even slightly out of step - taking payments and enrolling nobody. The
            // caveat it warns about, partial deserialisation, does not bite here: the
            // three fields read below are stable primitives.
            stripeEvent = EventUtility.ConstructEvent(
                payload, signature, _stripe.WebhookSecret, throwOnApiVersionMismatch: false);
        }
        catch (StripeException ex)
        {
            logger.LogWarning(ex, "Rejected a Stripe webhook with a bad signature");
            return BadRequest();
        }
        catch (Exception ex)
        {
            // A body that is not an event at all. Refused, not retried.
            logger.LogWarning(ex, "Rejected an unreadable Stripe webhook");
            return BadRequest();
        }

        if (stripeEvent.Type != "checkout.session.completed") return Ok();

        if (stripeEvent.Data.Object is not Session session)
        {
            logger.LogWarning("checkout.session.completed carried no session");
            return Ok();
        }

        // Only a session that is actually paid enrols anyone. A session can complete
        // while payment is still processing for some methods.
        if (!string.Equals(session.PaymentStatus, "paid", StringComparison.OrdinalIgnoreCase))
        {
            logger.LogInformation("Session {Session} completed but is {Status}", session.Id, session.PaymentStatus);
            return Ok();
        }

        if (!Guid.TryParse(session.Metadata.GetValueOrDefault("courseId"), out var courseId)
            || !Guid.TryParse(session.Metadata.GetValueOrDefault("userId"), out var userId))
        {
            logger.LogWarning("Session {Session} is missing the metadata needed to enrol anyone", session.Id);
            // 200, not an error: retrying will not make the metadata appear, and Stripe
            // would otherwise redeliver this for days.
            return Ok();
        }

        var course = await db.Courses.Include(c => c.Lessons).FirstOrDefaultAsync(c => c.Id == courseId, ct);
        if (course is null)
        {
            logger.LogError("Paid session {Session} refers to course {Course}, which no longer exists",
                session.Id, courseId);
            return Ok();
        }

        var code = session.Metadata.GetValueOrDefault("discountCode");
        var result = await enrolments.EnrolAsync(
            userId, course, string.IsNullOrWhiteSpace(code) ? null : code, session.Id, ct);

        logger.LogInformation(
            "Session {Session} enrolled {User} in {Course} ({Existing})",
            session.Id, userId, courseId, result.AlreadyExisted ? "already enrolled" : "new enrolment");

        return Ok();
    }
}
