using System.Security.Cryptography;
using CourseBridge.Api.Auth;
using CourseBridge.Api.Contracts;
using CourseBridge.Api.Services;
using CourseBridge.Domain.Entities;
using CourseBridge.Infrastructure.Persistence;
using CourseBridge.Infrastructure.Security;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CourseBridge.Api.Controllers;

/// <summary>
/// Credentials and preferences a person manages for their own account.
/// </summary>
[ApiController]
[Route("api/account")]
[Authorize]
public class AccountController(
    CourseBridgeDbContext db,
    IPasswordHasher hasher,
    ITokenService tokens,
    IEmailSender email,
    IWebHostEnvironment env,
    ILogger<AccountController> logger) : ControllerBase
{
    private const int OtpLifetimeMinutes = 10;
    private const int MaxOtpAttempts = 5;

    /// <summary>
    /// How long a freshly sent code stands before another will be emailed. Signing in does
    /// not make this safe to skip: the address a change is sent to is chosen by the caller
    /// and belongs to someone else, so without a wait an account is a way to mail a stranger
    /// on repeat.
    /// </summary>
    private static readonly TimeSpan ResendCooldown = TimeSpan.FromSeconds(45);

    // ------------------------------------------------------------------
    // Password
    // ------------------------------------------------------------------

    /// <summary>
    /// Changes the caller's password. The current one is required - an unattended session
    /// must not be enough to take an account over - and every other session is signed out
    /// by default, which is the point of changing it after a suspected compromise.
    /// </summary>
    [HttpPost("password")]
    public async Task<IActionResult> ChangePassword(ChangePasswordRequest request, CancellationToken ct)
    {
        var userId = User.UserId();
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null) return Unauthorized();

        if (!hasher.Verify(request.CurrentPassword, user.PasswordHash))
            return BadRequest(new ApiError("password_incorrect", "Your current password is not right."));

        if (hasher.Verify(request.NewPassword, user.PasswordHash))
            return BadRequest(new ApiError("password_unchanged", "That is already your password."));

        if (!IsStrongEnough(request.NewPassword))
            return BadRequest(new ApiError("password_weak",
                "Use at least 8 characters, with an uppercase letter and a number."));

        user.PasswordHash = hasher.Hash(request.NewPassword);

        if (request.SignOutOtherSessions)
        {
            // The current session keeps its access token until it expires, but it cannot
            // refresh - so everything, here included, is re-authenticated shortly.
            await db.RefreshTokens
                .Where(t => t.UserId == userId && t.RevokedAt == null)
                .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAt, DateTimeOffset.UtcNow), ct);
        }

        await db.SaveChangesAsync(ct);

        // Told, not asked: if this was not them, they need to know now.
        await email.SendAsync(user.Email, "Your CourseBridge password was changed",
            EmailTemplates.PasswordChanged(user.FirstName), ct);

        logger.LogInformation("Password changed for {UserId}", userId);
        return NoContent();
    }

    // ------------------------------------------------------------------
    // Email
    // ------------------------------------------------------------------

    /// <summary>
    /// Begins an email change by sending a code to the proposed address. Nothing moves
    /// until that code comes back, so a typo cannot lock anyone out.
    /// </summary>
    [HttpPost("email")]
    public async Task<ActionResult<EmailChangeStartedDto>> StartEmailChange(
        StartEmailChangeRequest request, CancellationToken ct)
    {
        var userId = User.UserId();
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null) return Unauthorized();

        if (!hasher.Verify(request.Password, user.PasswordHash))
            return BadRequest(new ApiError("password_incorrect", "That password is not right."));

        var target = request.NewEmail.Trim().ToLowerInvariant();

        if (string.Equals(target, user.Email, StringComparison.OrdinalIgnoreCase))
            return BadRequest(new ApiError("same_email", "That is already your address."));

        if (await db.Users.AnyAsync(u => u.Email == target, ct))
            return Conflict(new ApiError("email_taken", "An account with that email already exists."));

        var now = DateTimeOffset.UtcNow;

        var recent = await db.EmailChangeRequests
            .Where(r => r.UserId == userId && !r.Completed && r.OtpSentAt > now - ResendCooldown)
            .OrderByDescending(r => r.OtpSentAt)
            .FirstOrDefaultAsync(ct);

        if (recent is not null)
        {
            // Asking again for the same address is someone who did not see the first mail:
            // the code already sent is still the live one, so hand back its request rather
            // than sending a second. Nothing is lost and the open page keeps working.
            if (string.Equals(recent.NewEmail, target, StringComparison.OrdinalIgnoreCase))
                return Ok(new EmailChangeStartedDto(recent.Id, recent.NewEmail, OtpLifetimeMinutes * 60, null));

            // A different address inside the window is the shape mail-bombing takes, so it
            // waits. Said plainly with the time left, because correcting a typo lands here too.
            var wait = (int)Math.Ceiling((recent.OtpSentAt + ResendCooldown - now).TotalSeconds);
            Response.Headers.RetryAfter = wait.ToString();

            return StatusCode(StatusCodes.Status429TooManyRequests, new ApiError("resend_cooldown",
                $"You just requested a code. Try another address in {wait} second(s)."));
        }

        await db.EmailChangeRequests.Where(r => r.UserId == userId && !r.Completed)
            .ExecuteDeleteAsync(ct);

        var code = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6");
        var change = new EmailChangeRequest
        {
            UserId = userId,
            NewEmail = target,
            OtpHash = tokens.HashRefreshToken(code),
            ExpiresAt = now.AddMinutes(OtpLifetimeMinutes),
            OtpSentAt = now,
            CreatedAt = now
        };

        db.EmailChangeRequests.Add(change);
        await db.SaveChangesAsync(ct);

        // Sent to the new address: proving control of it is the whole point.
        await email.SendAsync(target, "Confirm your new CourseBridge email",
            EmailTemplates.EmailChange(code), ct);

        return Ok(new EmailChangeStartedDto(change.Id, target, OtpLifetimeMinutes * 60,
            env.IsDevelopment() ? code : null));
    }

    /// <summary>
    /// Sends a fresh code for a change already under way.
    ///
    /// Unlike starting one, this does not ask for the password again: the change was
    /// authorised when it began, and the only thing this can do is mail the same address
    /// that was approved then. Requiring the password here would mean holding it in the
    /// page for the length of the flow, which is a worse trade than not asking.
    /// </summary>
    [HttpPost("email/resend")]
    public async Task<ActionResult<EmailChangeStartedDto>> ResendEmailChange(
        ResendEmailChangeRequest request, CancellationToken ct)
    {
        var userId = User.UserId();
        var change = await db.EmailChangeRequests
            .FirstOrDefaultAsync(r => r.Id == request.RequestId && r.UserId == userId && !r.Completed, ct);

        if (change is null) return NotFound(new ApiError("request_not_found", "Start the change again."));

        var now = DateTimeOffset.UtcNow;
        if (change.ExpiresAt < now)
            return BadRequest(new ApiError("otp_expired", "That code has expired. Start again."));

        // Inside the cooldown nothing is sent: the code already in the inbox is still live,
        // so this is a no-op rather than a failure.
        if (change.OtpSentAt > now - ResendCooldown)
            return Ok(new EmailChangeStartedDto(change.Id, change.NewEmail, OtpLifetimeMinutes * 60, null));

        // A new code retires the old one - only the hash is stored, so the previous code
        // cannot be sent again even if we wanted to.
        var code = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6");
        change.OtpHash = tokens.HashRefreshToken(code);
        change.ExpiresAt = now.AddMinutes(OtpLifetimeMinutes);
        change.OtpSentAt = now;
        change.Attempts = 0;
        await db.SaveChangesAsync(ct);

        await email.SendAsync(change.NewEmail, "Confirm your new CourseBridge email",
            EmailTemplates.EmailChange(code), ct);

        return Ok(new EmailChangeStartedDto(change.Id, change.NewEmail, OtpLifetimeMinutes * 60,
            env.IsDevelopment() ? code : null));
    }

    [HttpPost("email/confirm")]
    public async Task<ActionResult<UserProfileDto>> ConfirmEmailChange(
        ConfirmEmailChangeRequest request, CancellationToken ct)
    {
        var userId = User.UserId();
        var change = await db.EmailChangeRequests
            .FirstOrDefaultAsync(r => r.Id == request.RequestId && r.UserId == userId && !r.Completed, ct);

        if (change is null) return NotFound(new ApiError("request_not_found", "Start the change again."));

        if (change.ExpiresAt < DateTimeOffset.UtcNow)
            return BadRequest(new ApiError("otp_expired", "That code has expired. Start again."));

        if (change.Attempts >= MaxOtpAttempts)
            return BadRequest(new ApiError("too_many_attempts", "Too many wrong codes. Start again."));

        var matches = CryptographicOperations.FixedTimeEquals(
            Convert.FromHexString(change.OtpHash),
            Convert.FromHexString(tokens.HashRefreshToken(request.Code.Trim())));

        if (!matches)
        {
            change.Attempts++;
            await db.SaveChangesAsync(ct);
            return BadRequest(new ApiError("otp_invalid",
                $"That code is not right. {MaxOtpAttempts - change.Attempts} attempt(s) left."));
        }

        // Someone else may have claimed the address while this was in flight.
        if (await db.Users.AnyAsync(u => u.Email == change.NewEmail && u.Id != userId, ct))
            return Conflict(new ApiError("email_taken", "That address was taken while you were confirming."));

        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null) return Unauthorized();

        var previous = user.Email;
        user.Email = change.NewEmail;
        change.Completed = true;

        await db.SaveChangesAsync(ct);

        // The old address deserves to hear that it is no longer the account's.
        await email.SendAsync(previous, "Your CourseBridge email was changed",
            EmailTemplates.PasswordChanged(user.FirstName), ct);

        logger.LogInformation("Email changed for {UserId}", userId);

        var access = HttpContext.RequestServices.GetRequiredService<AccessService>();
        var (tier, permissions) = await access.ResolveAsync(user, ct);
        return Ok(user.ToProfile(tier, permissions));
    }

    private static bool IsStrongEnough(string password) =>
        password.Length >= 8 && password.Any(char.IsUpper) && password.Any(char.IsDigit);
}
