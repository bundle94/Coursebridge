namespace CourseBridge.Api.Auth;

/// <summary>
/// The refresh cookie's name and path in one place: it is written by sign-in and cleared by
/// both sign-out and account deactivation, and those must agree or the cookie is orphaned.
/// </summary>
public static class AuthCookies
{
    public const string Refresh = "cb_refresh";
    public const string RefreshPath = "/api/auth";

    public static CookieOptions ClearOptions() => new() { Path = RefreshPath };
}
