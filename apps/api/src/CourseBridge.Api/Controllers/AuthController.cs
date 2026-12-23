using System.Security.Cryptography;
using CourseBridge.Api.Auth;
using CourseBridge.Api.Configuration;
using CourseBridge.Api.Contracts;
using CourseBridge.Api.Services;
using CourseBridge.Domain.Entities;
using CourseBridge.Domain.Enums;
using CourseBridge.Infrastructure.Persistence;
using CourseBridge.Infrastructure.Security;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CourseBridge.Api.Controllers;

[ApiController]
[Route("api/auth")]
public class AuthController(
    CourseBridgeDbContext db,
    IPasswordHasher hasher,
    ITokenService tokens,
    IEmailSender email,
    AccessService access,
    IWebHostEnvironment env,
    PlatformSettings settings,
    ILogger<AuthController> logger) : ControllerBase
{
    private const string RefreshCookie = AuthCookies.Refresh;

    // ------------------------------------------------------------------
    // Registration wizard
    // ------------------------------------------------------------------

    /// <summary>Steps 1 and 2 of the wizard: role is chosen, email is submitted, OTP goes out.</summary>
    /// <summary>
    /// How long a freshly sent code stands before another will be emailed. Matches the
    /// countdown the wizard shows, but this is the one that binds: these endpoints are
    /// anonymous and mail whatever address they are given, so a timer that lives only in
    /// the client leaves a way to flood a stranger's inbox.
    /// </summary>
    private static readonly TimeSpan OtpResendCooldown = TimeSpan.FromSeconds(45);

    [HttpPost("register/start")]
    [ProducesResponseType<StartRegistrationResponse>(StatusCodes.Status200OK)]
    public async Task<IActionResult> StartRegistration(StartRegistrationRequest request, CancellationToken ct)
    {
        if (request.Role == UserRole.Admin)
            return BadRequest(new ApiError("role_not_self_serve", "Admin accounts are provisioned internally."));

        var normalised = request.Email.Trim().ToLowerInvariant();

        if (await db.Users.AnyAsync(u => u.Email == normalised, ct))
            return Conflict(new ApiError("email_taken", "An account with that email already exists."));

        var lifetimeMinutes = await settings.GetIntAsync(SettingKeys.OtpLifetimeMinutes, ct);
        var now = DateTimeOffset.UtcNow;

        // A code sent moments ago is still in flight. Hand back the session it belongs to
        // rather than mailing a second one - otherwise restarting the wizard in a loop is
        // an unbounded way to mail an address that never asked for any of this.
        var recent = await db.RegistrationSessions.FirstOrDefaultAsync(
            s => s.Email == normalised && !s.Completed && s.Role == request.Role
                 && s.OtpSentAt > now - OtpResendCooldown, ct);

        if (recent is not null)
            return Ok(new StartRegistrationResponse(recent.Id, normalised, lifetimeMinutes * 60, null));

        // Any half-finished attempt for this address is superseded.
        await db.RegistrationSessions
            .Where(s => s.Email == normalised && !s.Completed)
            .ExecuteDeleteAsync(ct);

        var code = GenerateOtp();
        var session = new RegistrationSession
        {
            Email = normalised,
            Role = request.Role,
            OtpHash = tokens.HashRefreshToken(code),
            OtpExpiresAt = now.AddMinutes(lifetimeMinutes),
            OtpSentAt = now
        };

        db.RegistrationSessions.Add(session);
        await db.SaveChangesAsync(ct);
        await email.SendAsync(normalised, "Your CourseBridge verification code", EmailTemplates.Otp(code), ct);

        // The code is echoed in development only, so the flow is testable without a mail server.
        return Ok(new StartRegistrationResponse(session.Id, normalised, lifetimeMinutes * 60,
            env.IsDevelopment() ? code : null));
    }

    /// <summary>Step 3: check the emailed code.</summary>
    [HttpPost("register/verify-otp")]
    public async Task<IActionResult> VerifyOtp(VerifyOtpRequest request, CancellationToken ct)
    {
        var session = await db.RegistrationSessions.FirstOrDefaultAsync(s => s.Id == request.SessionId, ct);
        if (session is null || session.Completed)
            return NotFound(new ApiError("session_not_found", "Start the sign-up again."));

        if (session.OtpExpiresAt < DateTimeOffset.UtcNow)
            return BadRequest(new ApiError("otp_expired", "That code has expired. Request a new one."));

        var maxAttempts = await settings.GetIntAsync(SettingKeys.OtpMaxAttempts, ct);
        if (session.Attempts >= maxAttempts)
            return BadRequest(new ApiError("too_many_attempts", "Too many incorrect codes. Request a new one."));

        var matches = CryptographicOperations.FixedTimeEquals(
            Convert.FromHexString(session.OtpHash),
            Convert.FromHexString(tokens.HashRefreshToken(request.Code.Trim())));

        if (!matches)
        {
            session.Attempts++;
            await db.SaveChangesAsync(ct);
            return BadRequest(new ApiError("otp_invalid",
                $"That code is not right. {Math.Max(0, maxAttempts - session.Attempts)} attempt(s) left."));
        }

        session.OtpVerified = true;
        await db.SaveChangesAsync(ct);
        return Ok(new VerifyOtpResponse(session.Id, true));
    }

    [HttpPost("register/resend-otp")]
    public async Task<IActionResult> ResendOtp(ResendOtpRequest request, CancellationToken ct)
    {
        var session = await db.RegistrationSessions.FirstOrDefaultAsync(s => s.Id == request.SessionId, ct);
        if (session is null || session.Completed)
            return NotFound(new ApiError("session_not_found", "Start the sign-up again."));

        if (session.ResendCount >= await settings.GetIntAsync(SettingKeys.OtpMaxResends, ct))
            return BadRequest(new ApiError("resend_limit", "Resend limit reached. Start the sign-up again."));

        var lifetimeMinutes = await settings.GetIntAsync(SettingKeys.OtpLifetimeMinutes, ct);
        var now = DateTimeOffset.UtcNow;

        // Inside the cooldown, nothing is sent and nothing is spent: the code already in
        // the inbox is still the live one, so this is a no-op rather than a failure.
        if (session.OtpSentAt > now - OtpResendCooldown)
            return Ok(new StartRegistrationResponse(session.Id, session.Email, lifetimeMinutes * 60, null));

        var code = GenerateOtp();
        session.OtpHash = tokens.HashRefreshToken(code);
        session.OtpExpiresAt = now.AddMinutes(lifetimeMinutes);
        session.OtpSentAt = now;
        session.Attempts = 0;
        session.ResendCount++;
        await db.SaveChangesAsync(ct);

        await email.SendAsync(session.Email, "Your CourseBridge verification code", EmailTemplates.Otp(code), ct);
        return Ok(new StartRegistrationResponse(session.Id, session.Email, lifetimeMinutes * 60,
            env.IsDevelopment() ? code : null));
    }

    /// <summary>Step 4: names, phone and password. The account is created here.</summary>
    [HttpPost("register/complete")]
    public async Task<IActionResult> CompleteRegistration(CompleteRegistrationRequest request, CancellationToken ct)
    {
        var session = await db.RegistrationSessions.FirstOrDefaultAsync(s => s.Id == request.SessionId, ct);
        if (session is null || session.Completed)
            return NotFound(new ApiError("session_not_found", "Start the sign-up again."));

        if (!session.OtpVerified)
            return BadRequest(new ApiError("otp_required", "Verify your email before finishing."));

        if (await db.Users.AnyAsync(u => u.Email == session.Email, ct))
            return Conflict(new ApiError("email_taken", "An account with that email already exists."));

        var user = new User
        {
            Email = session.Email,
            PasswordHash = hasher.Hash(request.Password),
            FirstName = request.FirstName.Trim(),
            LastName = request.LastName.Trim(),
            PhoneNumber = request.PhoneNumber.Trim(),
            Role = session.Role,
            EmailVerified = true
        };

        db.Users.Add(user);
        db.Subscriptions.Add(access.CreateFreeSubscription(user.Id));
        session.Completed = true;
        await db.SaveChangesAsync(ct);

        logger.LogInformation("Registered {Role} account {Email}", user.Role, user.Email);
        return Ok(await IssueSessionAsync(user, persistent: false, ct));
    }

    // ------------------------------------------------------------------
    // Sign in / out
    // ------------------------------------------------------------------

    [HttpPost("login")]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Login(LoginRequest request, CancellationToken ct)
    {
        var normalised = request.Email.Trim().ToLowerInvariant();
        var user = await db.Users.FirstOrDefaultAsync(u => u.Email == normalised, ct);

        // Same response either way, so the endpoint does not confirm which emails exist.
        if (user is null || !hasher.Verify(request.Password, user.PasswordHash))
            return Unauthorized(new ApiError("invalid_credentials", "Email or password is incorrect."));

        if (!user.IsActive)
            return Unauthorized(new ApiError("account_disabled", "This account has been disabled."));

        user.LastLoginAt = DateTimeOffset.UtcNow;
        return Ok(await IssueSessionAsync(user, request.RememberMe, ct));
    }

    /// <summary>Swaps a valid refresh token for a new access token, rotating the refresh token.</summary>
    [HttpPost("refresh")]
    public async Task<IActionResult> Refresh([FromBody] RefreshRequest? body, CancellationToken ct)
    {
        var raw = Request.Cookies[RefreshCookie] ?? body?.RefreshToken;
        if (string.IsNullOrWhiteSpace(raw))
            return Unauthorized(new ApiError("no_refresh_token", "Sign in again."));

        var hash = tokens.HashRefreshToken(raw);
        var stored = await db.RefreshTokens.Include(t => t.User)
            .FirstOrDefaultAsync(t => t.TokenHash == hash, ct);

        if (stored is null || !stored.IsActive)
        {
            ClearRefreshCookie();
            return Unauthorized(new ApiError("refresh_rejected", "Your session has expired. Sign in again."));
        }

        stored.RevokedAt = DateTimeOffset.UtcNow;   // single-use: rotate on every refresh
        return Ok(await IssueSessionAsync(stored.User, stored.Persistent, ct));
    }

    [HttpPost("logout")]
    [Authorize]
    public async Task<IActionResult> Logout(CancellationToken ct)
    {
        var raw = Request.Cookies[RefreshCookie];
        if (!string.IsNullOrWhiteSpace(raw))
        {
            var hash = tokens.HashRefreshToken(raw);
            await db.RefreshTokens.Where(t => t.TokenHash == hash)
                .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAt, DateTimeOffset.UtcNow), ct);
        }

        ClearRefreshCookie();
        return NoContent();
    }

    [HttpGet("me")]
    [Authorize]
    public async Task<IActionResult> Me(CancellationToken ct)
    {
        var user = await db.Users.FindAsync([User.UserId()], ct);
        if (user is null) return Unauthorized();

        var (tier, permissions) = await access.ResolveAsync(user, ct);
        return Ok(user.ToProfile(tier, permissions));
    }

    // ------------------------------------------------------------------

    private async Task<AuthResponse> IssueSessionAsync(User user, bool persistent, CancellationToken ct)
    {
        var (tier, permissions) = await access.ResolveAsync(user, ct);
        var accessToken = tokens.CreateAccessToken(user, tier, permissions, out var accessExpires);

        var (refreshRaw, refreshHash) = tokens.CreateRefreshToken();
        var refreshExpires = DateTimeOffset.UtcNow.Add(tokens.RefreshLifetime(persistent));

        db.RefreshTokens.Add(new RefreshToken
        {
            UserId = user.Id,
            TokenHash = refreshHash,
            ExpiresAt = refreshExpires,
            Persistent = persistent,
            UserAgent = Request.Headers.UserAgent.ToString()[..Math.Min(256, Request.Headers.UserAgent.ToString().Length)]
        });
        await db.SaveChangesAsync(ct);

        Response.Cookies.Append(RefreshCookie, refreshRaw, new CookieOptions
        {
            HttpOnly = true,
            Secure = !env.IsDevelopment(),
            SameSite = SameSiteMode.Lax,
            Path = AuthCookies.RefreshPath,
            // "Remember me" is what makes the cookie outlive the browser session.
            Expires = persistent ? refreshExpires : null
        });

        return new AuthResponse(accessToken, accessExpires, user.ToProfile(tier, permissions));
    }

    private void ClearRefreshCookie() =>
        Response.Cookies.Delete(RefreshCookie, AuthCookies.ClearOptions());

    private static string GenerateOtp() => RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6");
}
