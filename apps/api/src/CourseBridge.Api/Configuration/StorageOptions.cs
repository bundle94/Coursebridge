namespace CourseBridge.Api.Configuration;

/// <summary>
/// Where uploads live. Local disk by default so nothing extra is needed to run the project;
/// point it at an S3-compatible store for a real deployment.
/// </summary>
public class StorageOptions
{
    public const string Section = "Storage";

    /// <summary>"Local" or "S3".</summary>
    public string Provider { get; set; } = "Local";

    public string ServiceUrl { get; set; } = "";
    public string Bucket { get; set; } = "coursebridge";
    public string AccessKey { get; set; } = "";
    public string SecretKey { get; set; } = "";

    /// <summary>Garage requires a region name even though it ignores it. "garage" is the usual value.</summary>
    public string Region { get; set; } = "garage";

    /// <summary>
    /// Garage serves buckets as a path on one host rather than as a subdomain, so this is
    /// true for it and for MinIO. Only AWS itself wants virtual-host style.
    /// </summary>
    public bool ForcePathStyle { get; set; } = true;

    /// <summary>
    /// Garage rejects the streaming chunked signature the SDK uses by default, so the
    /// payload signature is skipped for it. The SDK only permits that over HTTPS - it
    /// would otherwise leave the body unauthenticated on the wire - so see
    /// <see cref="SkipPayloadSigning"/>, which is what actually gets applied.
    /// </summary>
    public bool DisablePayloadSigning { get; set; } = true;

    /// <summary>
    /// Only skip the signature when the transport already protects the body. Over plain
    /// HTTP the SDK refuses outright, which would turn a working configuration into a 500
    /// at the first upload.
    /// </summary>
    public bool SkipPayloadSigning =>
        DisablePayloadSigning && ServiceUrl.StartsWith("https://", StringComparison.OrdinalIgnoreCase);

    /// <summary>Public read address for objects - Garage's web endpoint, or a CDN in front.</summary>
    public string PublicBaseUrl { get; set; } = "";

    /// <summary>Optional prefix, so one bucket can hold more than this application.</summary>
    public string KeyPrefix { get; set; } = "";

    /// <summary>
    /// Sign lesson video and attachment URLs so they expire.
    ///
    /// Only lesson media. Avatars and cover art stay on stable public URLs: they are meant
    /// to be seen, and a URL that changes on every page load can never be cached by a
    /// browser, which would cost far more than it protects.
    /// </summary>
    public bool PresignMedia { get; set; }

    /// <summary>
    /// How long a signed URL stays good. Long enough to watch a lesson through without it
    /// dying mid-playback - a browser that re-requests a range against an expired URL gets
    /// a 403 and the video stops.
    /// </summary>
    public int PresignLifetimeMinutes { get; set; } = 360;

    public bool UsesS3 => Provider.Equals("S3", StringComparison.OrdinalIgnoreCase);
}
