using System.Globalization;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace CourseBridge.Api.Services;

public class TranscriptionOptions
{
    public const string SectionName = "Transcription";

    /// <summary>
    /// Deepgram API key. A deployment secret, deliberately not an admin setting - the
    /// toggle in the admin screen decides whether the feature runs, this decides who
    /// pays for it, and the two do not belong in the same place.
    /// </summary>
    public string ApiKey { get; set; } = string.Empty;

    /// <summary>Their current general-purpose model. Overridable without a deploy.</summary>
    public string Model { get; set; } = "nova-3";

    public bool Configured => !string.IsNullOrWhiteSpace(ApiKey);
}

public record TranscriptionResult(bool Ok, string? Vtt = null, string? Error = null);

/// <summary>
/// Speech recognition for lesson videos, via Deepgram's pre-recorded endpoint.
///
/// Deepgram is handed the media's URL and fetches it itself, which is the whole reason
/// this needs no ffmpeg: the decoding happens their side. The consequence is that the
/// URL must be reachable from the internet - which is true of object storage and is not
/// true of a local disk in development, where the job will fail with a clear message
/// rather than appearing to hang.
/// </summary>
public class DeepgramTranscriber(
    HttpClient http,
    Microsoft.Extensions.Options.IOptions<TranscriptionOptions> options,
    ILogger<DeepgramTranscriber> logger)
{
    private readonly TranscriptionOptions _options = options.Value;

    public bool Configured => _options.Configured;

    public async Task<TranscriptionResult> TranscribeAsync(string mediaUrl, CancellationToken ct)
    {
        if (!_options.Configured) return new TranscriptionResult(false, Error: "No transcription key is configured.");

        if (!Uri.TryCreate(mediaUrl, UriKind.Absolute, out var uri)
            || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
        {
            return new TranscriptionResult(false, Error: "The video has no public address to transcribe from.");
        }

        if (uri.IsLoopback)
        {
            return new TranscriptionResult(false,
                Error: "Automatic captions need storage the transcription service can reach. "
                     + "Local files cannot be transcribed - upload a .vtt by hand instead.");
        }

        // utterances=true is what makes this usable as captions: it returns sentence-sized
        // spans with timings, rather than one wall of text or a list of single words.
        var endpoint = "https://api.deepgram.com/v1/listen"
            + $"?model={Uri.EscapeDataString(_options.Model)}&smart_format=true&punctuate=true&utterances=true";

        using var request = new HttpRequestMessage(HttpMethod.Post, endpoint);
        request.Headers.Authorization = new AuthenticationHeaderValue("Token", _options.ApiKey);
        request.Content = new StringContent(
            JsonSerializer.Serialize(new { url = mediaUrl }), Encoding.UTF8, "application/json");

        try
        {
            using var response = await http.SendAsync(request, ct);
            var body = await response.Content.ReadAsStringAsync(ct);

            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("Deepgram returned {Status} for {Url}: {Body}",
                    (int)response.StatusCode, mediaUrl, Truncate(body, 400));

                // The provider's own message is more useful than a generic one, but it is
                // third-party text on a creator's screen, so it is trimmed and bounded.
                return new TranscriptionResult(false, Error: DescribeFailure(response.StatusCode, body));
            }

            var utterances = JsonSerializer.Deserialize<DeepgramResponse>(body)?.Results?.Utterances;
            if (utterances is null || utterances.Count == 0)
                return new TranscriptionResult(false, Error: "No speech was recognised in that video.");

            return new TranscriptionResult(true, ToVtt(utterances));
        }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested)
        {
            return new TranscriptionResult(false, Error: "Transcription timed out.");
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Transcription failed for {Url}", mediaUrl);
            return new TranscriptionResult(false, Error: "Transcription could not be completed.");
        }
    }

    private static string DescribeFailure(System.Net.HttpStatusCode status, string body) => status switch
    {
        System.Net.HttpStatusCode.Unauthorized or System.Net.HttpStatusCode.Forbidden
            => "The transcription service rejected our key.",
        System.Net.HttpStatusCode.PaymentRequired
            => "The transcription account is out of credit.",
        System.Net.HttpStatusCode.TooManyRequests
            => "The transcription service is rate limiting us. It will be retried.",
        _ => Truncate(string.IsNullOrWhiteSpace(body) ? "The transcription service refused the video." : body, 200),
    };

    private static string Truncate(string text, int max) =>
        text.Length <= max ? text : text[..max] + "…";

    /// <summary>Utterances to a WebVTT file. Empty spans are skipped, not emitted blank.</summary>
    internal static string ToVtt(IReadOnlyList<Utterance> utterances)
    {
        var sb = new StringBuilder("WEBVTT\n\n");

        foreach (var u in utterances)
        {
            if (string.IsNullOrWhiteSpace(u.Transcript)) continue;
            sb.Append(Stamp(u.Start)).Append(" --> ").Append(Stamp(u.End)).Append('\n');
            sb.Append(u.Transcript.Trim()).Append("\n\n");
        }

        return sb.ToString();
    }

    private static string Stamp(double seconds)
    {
        var t = TimeSpan.FromSeconds(Math.Max(0, seconds));
        return t.ToString(@"hh\:mm\:ss\.fff", CultureInfo.InvariantCulture);
    }

    internal record Utterance(
        [property: JsonPropertyName("start")] double Start,
        [property: JsonPropertyName("end")] double End,
        [property: JsonPropertyName("transcript")] string? Transcript);

    private record DeepgramResults(
        [property: JsonPropertyName("utterances")] List<Utterance>? Utterances);

    private record DeepgramResponse(
        [property: JsonPropertyName("results")] DeepgramResults? Results);
}
