using CourseBridge.Api.Configuration;
using CourseBridge.Domain.Entities;
using CourseBridge.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace CourseBridge.Api.Services;

/// <summary>
/// Writing the enrolment row, in the one place that knows how to price it.
///
/// Shared between the direct path (free courses, and deployments with no payment
/// provider) and the Stripe webhook, because those two must produce identical rows. A
/// second copy of this arithmetic is how a student ends up paying one figure and the
/// creator being credited for another.
/// </summary>
public class Enrolments(CourseBridgeDbContext db, PlatformSettings settings, Discounts discounts)
{
    public record Result(Enrollment Enrollment, bool AlreadyExisted);

    /// <summary>
    /// Creates the enrolment, or returns the existing one untouched.
    ///
    /// Idempotent on purpose: Stripe retries a webhook until it gets a 2xx, so this will
    /// be called more than once for the same payment and must not enrol twice, charge
    /// the discount's redemption counter twice, or fail.
    /// </summary>
    public async Task<Result> EnrolAsync(
        Guid userId, Course course, string? discountCode, string? paymentReference,
        CancellationToken ct)
    {
        var existing = await db.Enrollments
            .Include(e => e.Progress)
            .FirstOrDefaultAsync(e => e.CourseId == course.Id && e.StudentId == userId, ct);

        if (existing is not null)
        {
            // A webhook arriving after a row already exists still carries the reference
            // worth recording - the row may have been created by an earlier delivery.
            if (existing.PaymentReference is null && paymentReference is not null)
            {
                existing.PaymentReference = paymentReference;
                existing.PaidAt ??= DateTimeOffset.UtcNow;
                await db.SaveChangesAsync(ct);
            }

            return new Result(existing, true);
        }

        var outcome = await discounts.EvaluateAsync(discountCode, course, ct);

        var listPrice = course.IsFree ? 0m : course.Price;
        var amount = Math.Max(0m, listPrice - outcome.AmountOff);
        var fee = await PlatformFeeAsync(amount, ct);

        var enrollment = new Enrollment
        {
            StudentId = userId,
            CourseId = course.Id,
            AmountPaid = amount,
            // Snapshotted: a later rate change must not rewrite what the creator earned.
            PlatformFee = fee,
            CreatorEarnings = amount - fee,
            DiscountCodeId = outcome.Code?.Id,
            DiscountCodeUsed = outcome.Code?.Code,
            DiscountAmount = outcome.AmountOff,
            PaymentReference = paymentReference,
            PaidAt = paymentReference is null ? null : DateTimeOffset.UtcNow,
        };

        if (outcome.Code is not null) outcome.Code.Redemptions++;

        db.Enrollments.Add(enrollment);
        await db.SaveChangesAsync(ct);

        return new Result(enrollment, false);
    }

    /// <summary>
    /// What the platform keeps from a sale of <paramref name="amount"/>: a percentage,
    /// optionally capped, plus an optional flat fee.
    ///
    /// Three rules worth stating, because each of them is a way a creator could otherwise
    /// end up owing money on a sale:
    ///  - nothing at all is charged on a zero-value enrolment, so a free course and a
    ///    100%-off code cost the creator nothing;
    ///  - the cap applies to the percentage only - a flat fee that the cap could erase
    ///    would not be a flat fee;
    ///  - the total can never exceed the amount paid, so earnings never go negative on a
    ///    sale smaller than the flat fee.
    /// </summary>
    private async Task<decimal> PlatformFeeAsync(decimal amount, CancellationToken ct)
    {
        if (amount <= 0m) return 0m;

        var percent = await settings.GetAsync(SettingKeys.PlatformCommissionPercent, ct);
        var cap = await settings.GetAsync(SettingKeys.PlatformCommissionCap, ct);
        var flat = await settings.GetAsync(SettingKeys.PlatformOrderFee, ct);

        var share = Math.Round(amount * percent / 100m, 2);
        if (cap > 0m) share = Math.Min(share, cap);

        return Math.Min(amount, share + flat);
    }
}
