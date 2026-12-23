using CourseBridge.Api.Auth;
using System.Security.Cryptography;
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
/// Resetting a password you cannot remember. Anonymous by necessity, which makes it the
/// most exposed surface on the platform, so every response is deliberately uninformative:
/// nothing here reveals whether an address belongs to an account.
/// </summary>
[ApiController]
[Route("api/auth/password-reset")]
[AllowAnonymous]
public class PasswordResetController(
    CourseBridgeDbContext db,
    IPasswordHasher hasher,
    ITokenService tokens,
    IEmailSender email,
    IWebHostEnvironment env,
    ILogger<PasswordResetController> logger) : ControllerBase
{
    private const int OtpLifetimeMinutes = 10;
    private const int MaxOtpAttempts = 5;

    /// <summary>
    /// How long a freshly sent code stands before another will be sent. The client shows the
    /// same countdown, but this is the one that matters: the endpoint is anonymous, so without
    /// it anyone could flood a stranger's inbox by calling start in a loop.
    /// </summary>
    private static readonly TimeSpan ResendCooldown = TimeSpan.FromSeconds(45);

    /// <summary>
    /// Sends a code to the address, if it belongs to an account.
    ///
    /// Always returns 200 with a request id, even when it does not. An unknown address gets
    /// a id that corresponds to no row, so the next step simply reports a wrong code - the
    /// caller learns nothing either way. Returning 404 here would turn this endpoint into a
    /// membership oracle for any email list.
    /// </summary>
    [HttpPost("start")]
    public async Task<ActionResult<PasswordResetStartedDto>> Start(
        StartPasswordResetRequest request, CancellationToken ct)
    {
        var address = request.Email.Trim().ToLowerInvariant();
        var user = await db.Users.FirstOrDefaultAsync(u => u.Email == address, ct);

        // No account, or a deactivated one: look busy and stop.
        if (user is null || !user.IsActive)
        {
            logger.LogInformation("Password reset requested for an address with no active account");
            return Ok(new PasswordResetStartedDto(Guid.NewGuid(), OtpLifetimeMinutes * 60, null));
        }

        var now = DateTimeOffset.UtcNow;

        // A code sent moments ago is almost certainly still in flight, or already read. Hand
        // back the request it belongs to rather than sending a second one - the caller cannot
        // tell this apart from a fresh send, which is the point.
        var recent = await db.PasswordResetRequests
            .Where(r => r.UserId == user.Id && !r.Completed && r.CreatedAt > now - ResendCooldown)
            .OrderByDescending(r => r.CreatedAt)
            .FirstOrDefaultAsync(ct);

        if (recent is not null)
            return Ok(new PasswordResetStartedDto(recent.Id, OtpLifetimeMinutes * 60, null));

        // One live request per person; starting again supersedes the last one.
        await db.PasswordResetRequests.Where(r => r.UserId == user.Id && !r.Completed)
            .ExecuteDeleteAsync(ct);

        var code = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6");
        var reset = new PasswordResetRequest
        {
            UserId = user.Id,
            OtpHash = tokens.HashRefreshToken(code),
            ExpiresAt = now.AddMinutes(OtpLifetimeMinutes)
        };

        db.PasswordResetRequests.Add(reset);
        await db.SaveChangesAsync(ct);

        await email.SendAsync(user.Email, "Reset your CourseBridge password",
            EmailTemplates.PasswordReset(code), ct);

        return Ok(new PasswordResetStartedDto(reset.Id, OtpLifetimeMinutes * 60,
            env.IsDevelopment() ? code : null));
    }

    /// <summary>
    /// Checks the emailed code and, if it is right, hands back a single-use reset token.
    ///
    /// Splitting this from the password step is a usability decision: it means someone who
    /// mistypes the code finds out before they have thought up a new password.
    /// </summary>
    [HttpPost("verify")]
    public async Task<ActionResult<PasswordResetVerifiedDto>> Verify(
        VerifyPasswordResetRequest request, CancellationToken ct)
    {
        var reset = await db.PasswordResetRequests
            .FirstOrDefaultAsync(r => r.Id == request.RequestId && !r.Completed, ct);

        var expired = reset is null || reset.ExpiresAt < DateTimeOffset.UtcNow;
        var exhausted = reset is not null && reset.Attempts >= MaxOtpAttempts;

        var matches = !expired && !exhausted && CryptographicOperations.FixedTimeEquals(
            Convert.FromHexString(reset!.OtpHash),
            Convert.FromHexString(tokens.HashRefreshToken(request.Code.Trim())));

        if (!matches)
        {
            if (reset is not null && !expired && !exhausted)
            {
                reset.Attempts++;
                await db.SaveChangesAsync(ct);
            }

            // One message for every failure, and no attempt counter. Saying "wrong code, 4
            // left" for a real account while an unknown address gets "expired" would turn
            // this endpoint into a test for whether an email is registered - which is the
            // one thing step one goes out of its way not to reveal.
            return BadRequest(new ApiError("otp_invalid",
                "That code is not right, or it has expired. Start again to get a new one."));
        }

        // 32 bytes of entropy, stored hashed like a refresh token: the database never holds
        // anything that could be replayed if it leaked.
        var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        reset.ResetTokenHash = tokens.HashRefreshToken(token);
        await db.SaveChangesAsync(ct);

        return Ok(new PasswordResetVerifiedDto(token));
    }

    /// <summary>
    /// Sets the new password and ends every existing session, because a reset is what you
    /// do when you suspect someone else has the old one.
    /// </summary>
    [HttpPost("complete")]
    public async Task<IActionResult> Complete(CompletePasswordResetRequest request, CancellationToken ct)
    {
        var reset = await db.PasswordResetRequests
            .Include(r => r.User)
            .FirstOrDefaultAsync(r => r.Id == request.RequestId && !r.Completed, ct);

        if (reset?.ResetTokenHash is null || reset.ExpiresAt < DateTimeOffset.UtcNow)
            return BadRequest(new ApiError("reset_invalid", "That reset has expired. Start again."));

        var matches = CryptographicOperations.FixedTimeEquals(
            Convert.FromHexString(reset.ResetTokenHash),
            Convert.FromHexString(tokens.HashRefreshToken(request.ResetToken.Trim())));

        if (!matches) return BadRequest(new ApiError("reset_invalid", "That reset has expired. Start again."));

        if (!IsStrongEnough(request.NewPassword))
            return BadRequest(new ApiError("password_weak",
                "Use at least 8 characters, with an uppercase letter and a number."));

        var user = reset.User;
        user.PasswordHash = hasher.Hash(request.NewPassword);
        reset.Completed = true;

        // Every session goes, including any the attacker holds.
        await db.RefreshTokens
            .Where(t => t.UserId == user.Id && t.RevokedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAt, DateTimeOffset.UtcNow), ct);

        await db.SaveChangesAsync(ct);

        await email.SendAsync(user.Email, "Your CourseBridge password was reset",
            EmailTemplates.PasswordChanged(user.FirstName), ct);

        logger.LogInformation("Password reset completed for {UserId}", user.Id);
        return NoContent();
    }

    private static bool IsStrongEnough(string password) =>
        password.Length >= 8 && password.Any(char.IsUpper) && password.Any(char.IsDigit);
}
