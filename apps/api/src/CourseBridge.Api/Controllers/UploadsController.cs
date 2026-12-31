using CourseBridge.Api.Auth;
using CourseBridge.Api.Configuration;
using CourseBridge.Api.Contracts;
using CourseBridge.Api.Services;
using CourseBridge.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CourseBridge.Api.Controllers;

[ApiController]
[Route("api/uploads")]
[Authorize]
public class UploadsController(
    IFileStorage storage,
    PlatformSettings settings,
    ILogger<UploadsController> logger) : ControllerBase
{
    private static readonly string[] VideoTypes = ["video/mp4", "video/webm", "video/ogg", "video/quicktime"];
    private static readonly string[] PdfTypes = ["application/pdf"];
    private static readonly string[] ImageTypes = ["image/png", "image/jpeg", "image/webp", "image/gif"];
    private static readonly string[] AudioTypes = ["audio/webm", "audio/ogg", "audio/mpeg", "audio/mp4", "audio/wav"];
    // Browsers send text/vtt for a .vtt file; some operating systems have no mapping for
    // the extension at all and fall back to text/plain or an empty type.
    private static readonly string[] CaptionTypes = ["text/vtt", "text/plain", "application/octet-stream", ""];

    // The attribute ceiling is the hard limit ASP.NET enforces before the request is even
    // buffered; it has to be a constant. The configured, admin-editable limit is checked
    // inside the action and is always at or below this.
    private const long RequestCeilingBytes = 10L * 1024 * 1024 * 1024;  // 10 GB
    private const long MegaByte = 1024 * 1024;

    [HttpPost("video")]
    [RequestSizeLimit(RequestCeilingBytes)]
    [RequiresPermission(Permission.ManageOwnCourses)]
    public Task<IActionResult> Video(IFormFile file, CancellationToken ct) =>
        StoreAsync(file, VideoTypes, SettingKeys.MaxVideoMb, "videos", ct, Inspect.Video);

    [HttpPost("pdf")]
    [RequestSizeLimit(RequestCeilingBytes)]
    [RequiresPermission(Permission.ManageOwnCourses)]
    public Task<IActionResult> Pdf(IFormFile file, CancellationToken ct) =>
        StoreAsync(file, PdfTypes, SettingKeys.MaxDocumentMb, "documents", ct, Inspect.Pdf);

    /// <summary>
    /// A WebVTT subtitle track for a lesson. Small enough to share the document limit.
    /// </summary>
    [HttpPost("captions")]
    [RequestSizeLimit(RequestCeilingBytes)]
    [RequiresPermission(Permission.ManageOwnCourses)]
    public Task<IActionResult> Captions(IFormFile file, CancellationToken ct) =>
        StoreAsync(file, CaptionTypes, SettingKeys.MaxDocumentMb, "captions", ct, Inspect.Vtt);

    [HttpPost("image")]
    [RequestSizeLimit(RequestCeilingBytes)]
    public Task<IActionResult> Image(IFormFile file, CancellationToken ct) =>
        StoreAsync(file, ImageTypes, SettingKeys.MaxImageMb, "images", ct, Inspect.Image);

    /// <summary>Voice notes recorded in chat. Gated on the Ultimate-only permission.</summary>
    [HttpPost("voice-note")]
    [RequestSizeLimit(RequestCeilingBytes)]
    [RequiresPermission(Permission.SendVoiceNote)]
    public Task<IActionResult> VoiceNote(IFormFile file, CancellationToken ct) =>
        StoreAsync(file, AudioTypes, SettingKeys.MaxVoiceNoteMb, "voice-notes", ct);

    /// <summary>
    /// A document attached to a chat message.
    ///
    /// Separate from <see cref="Pdf"/>, which is creator-only because it hangs worksheets
    /// off lessons; anyone in a conversation may attach one here. Still PDF only, and
    /// still structurally checked - accepting arbitrary binaries would mean storing and
    /// serving files nothing has looked inside.
    /// </summary>
    [HttpPost("chat-file")]
    [RequestSizeLimit(RequestCeilingBytes)]
    public Task<IActionResult> ChatFile(IFormFile file, CancellationToken ct) =>
        StoreAsync(file, PdfTypes, SettingKeys.MaxDocumentMb, "chat-files", ct, Inspect.Pdf);

    /// <summary>Which content check a given upload gets, beyond size and declared type.</summary>
    private enum Inspect { None, Image, Video, Pdf, Vtt }

    private async Task<IActionResult> StoreAsync(
        IFormFile file, string[] allowed, string limitKey, string folder, CancellationToken ct,
        Inspect inspect = Inspect.None)
    {
        if (file is null || file.Length == 0)
            return BadRequest(new ApiError("empty_file", "No file was uploaded."));

        var limitMb = await settings.GetIntAsync(limitKey, ct);
        if (file.Length > limitMb * MegaByte)
            return BadRequest(new ApiError("file_too_large", $"Maximum size is {limitMb} MB."));

        if (!allowed.Contains(file.ContentType, StringComparer.OrdinalIgnoreCase))
            return BadRequest(new ApiError("unsupported_type", $"{file.ContentType} is not accepted here."));

        // The content type above is whatever the client sent, so for anything we will hand
        // back to a browser the bytes are checked too: that they are the format claimed,
        // and that the container holds together. A file with a good header and a damaged
        // body passes every other check here and then fails silently at the far end.
        if (inspect != Inspect.None)
        {
            await using var bytes = file.OpenReadStream();

            var (ok, code, message) = inspect switch
            {
                Inspect.Image => Unpack(ImageValidator.Validate(bytes, file.ContentType)),
                Inspect.Video => Unpack(MediaValidator.ValidateVideo(bytes, file.ContentType)),
                Inspect.Pdf => Unpack(MediaValidator.ValidatePdf(bytes, file.ContentType)),
                Inspect.Vtt => Unpack(MediaValidator.ValidateVtt(bytes)),
                _ => (true, null, null),
            };

            if (!ok)
            {
                logger.LogInformation("Rejected a {Kind} upload: {Code}", inspect, code);
                return BadRequest(new ApiError(code!, message!));
            }
        }

        var stored = await storage.SaveAsync(file, folder, ct);
        return Ok(stored);
    }

    // The two validators return their own result shapes; this flattens both to one tuple.
    private static (bool, string?, string?) Unpack(ImageValidator.Result r) => (r.Ok, r.Code, r.Message);
    private static (bool, string?, string?) Unpack(MediaValidator.Result r) => (r.Ok, r.Code, r.Message);
}
