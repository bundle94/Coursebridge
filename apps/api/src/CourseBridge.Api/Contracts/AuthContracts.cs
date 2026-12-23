using System.ComponentModel.DataAnnotations;
using CourseBridge.Domain.Enums;

namespace CourseBridge.Api.Contracts;

// ---- Registration wizard ----

/// <summary>Step 1 + 2: pick a role and submit the email. Sends the OTP.</summary>
public record StartRegistrationRequest
{
    [Required] public UserRole Role { get; init; }
    [Required, EmailAddress, MaxLength(256)] public string Email { get; init; } = null!;
}

public record StartRegistrationResponse(Guid SessionId, string Email, int ExpiresInSeconds, string? DevOtp);

/// <summary>Step 3: verify the code that was emailed.</summary>
public record VerifyOtpRequest
{
    [Required] public Guid SessionId { get; init; }
    [Required, StringLength(6, MinimumLength = 6)] public string Code { get; init; } = null!;
}

public record VerifyOtpResponse(Guid SessionId, bool Verified);

public record ResendOtpRequest([Required] Guid SessionId);

/// <summary>Step 4: profile + password. Creates the account.</summary>
public record CompleteRegistrationRequest
{
    [Required] public Guid SessionId { get; init; }
    [Required, MaxLength(100)] public string FirstName { get; init; } = null!;
    [Required, MaxLength(100)] public string LastName { get; init; } = null!;
    [Required, Phone, MaxLength(32)] public string PhoneNumber { get; init; } = null!;
    [Required, MinLength(8), MaxLength(128)] public string Password { get; init; } = null!;
}

// ---- Sign in ----

public record LoginRequest
{
    [Required, EmailAddress] public string Email { get; init; } = null!;
    [Required] public string Password { get; init; } = null!;
    /// <summary>When true the refresh token is persistent and long-lived.</summary>
    public bool RememberMe { get; init; }
}

public record RefreshRequest(string? RefreshToken);

public record AuthResponse(
    string AccessToken,
    DateTimeOffset AccessTokenExpiresAt,
    UserProfileDto User);

public record UserProfileDto(
    Guid Id,
    string Email,
    string FirstName,
    string LastName,
    string FullName,
    string? PhoneNumber,
    string? AvatarUrl,
    string? Headline,
    UserRole Role,
    SubscriptionTier Tier,
    IReadOnlyCollection<string> Permissions,
    DateTimeOffset CreatedAt);
