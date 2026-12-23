namespace CourseBridge.Api.Auth;

public class JwtOptions
{
    public const string SectionName = "Jwt";

    public string Issuer { get; set; } = "coursebridge";
    public string Audience { get; set; } = "coursebridge.web";
    public string Signingkey { get; set; } = string.Empty;
    public int AccessTokenMinutes { get; set; } = 15;
    /// <summary>Refresh lifetime for a normal session (browser-session scoped).</summary>
    public int RefreshTokenDays { get; set; } = 1;
    /// <summary>Refresh lifetime when the user ticked "Remember me".</summary>
    public int PersistentRefreshTokenDays { get; set; } = 30;
}
