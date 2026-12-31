namespace CourseBridge.Api.Services;

public class StripeOptions
{
    public const string SectionName = "Stripe";

    /// <summary>Secret key. A deployment secret - never an admin setting, never sent to a browser.</summary>
    public string SecretKey { get; set; } = string.Empty;

    /// <summary>
    /// Signing secret for the webhook endpoint. Without it any caller could POST a
    /// "payment succeeded" event and enrol themselves for nothing, so an unsigned
    /// webhook is refused rather than trusted.
    /// </summary>
    public string WebhookSecret { get; set; } = string.Empty;

    /// <summary>Where Stripe sends the browser back to. The web app's origin.</summary>
    public string ReturnBaseUrl { get; set; } = "http://localhost:5173";

    /// <summary>
    /// Payments are only taken when a key is present. Without one the platform falls back
    /// to enrolling directly, which is what keeps local development usable - and is
    /// deliberately loud in the logs rather than silent.
    /// </summary>
    public bool Configured => !string.IsNullOrWhiteSpace(SecretKey);
}
