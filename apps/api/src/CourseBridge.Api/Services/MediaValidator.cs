using System.Buffers.Binary;

namespace CourseBridge.Api.Services;

/// <summary>
/// The same two checks <see cref="ImageValidator"/> makes, for video and PDF: that the
/// bytes are the format they claim to be, and that the container is structurally whole.
///
/// The declared content type is client-supplied and proves nothing on its own - a renamed
/// executable announced as video/mp4 would otherwise be stored and served back.
///
/// What this is not: a decoder. It will not tell you a video's frames are intact, only
/// that the container is one and has the parts a player needs. That is the honest limit of
/// checking without demuxing, and it still catches truncation, mislabelling and outright
/// rubbish, which is what actually turns up.
/// </summary>
public static class MediaValidator
{
    public record Result(bool Ok, string? Code = null, string? Message = null)
    {
        public static Result Fail(string code, string message) => new(false, code, message);
        public static readonly Result Good = new(true);
    }

    public static Result ValidateVideo(Stream stream, string declaredContentType)
    {
        try
        {
            var head = Read(stream, 64 * 1024);
            if (head.Length < 16) return Result.Fail("video_invalid", "That file is too small to be a video.");

            var sniffed = SniffVideo(head);
            if (sniffed is null)
                return Result.Fail("video_invalid", "That does not look like an MP4, WebM or Ogg video.");

            if (!VideoMatches(declaredContentType, sniffed))
                return Result.Fail("type_mismatch",
                    $"The file is {sniffed.ToUpperInvariant()} but was sent as {declaredContentType}.");

            return sniffed == "mp4" ? ValidateMp4(stream) : Result.Good;
        }
        catch (Exception)
        {
            return Result.Fail("video_corrupt", "That video could not be read. It may be damaged.");
        }
    }

    public static Result ValidatePdf(Stream stream, string declaredContentType)
    {
        try
        {
            if (!declaredContentType.Equals("application/pdf", StringComparison.OrdinalIgnoreCase))
                return Result.Fail("type_mismatch", $"{declaredContentType} is not a PDF.");

            var head = Read(stream, 1024);
            if (head.Length < 8) return Result.Fail("pdf_invalid", "That file is too small to be a PDF.");

            // "%PDF-" then a version such as 1.7 or 2.0.
            if (!(head[0] == '%' && head[1] == 'P' && head[2] == 'D' && head[3] == 'F' && head[4] == '-'))
                return Result.Fail("pdf_invalid", "That does not look like a PDF.");

            // A complete PDF ends with %%EOF. Some writers leave a little padding after it,
            // so the last couple of kilobytes are searched rather than only the final bytes.
            var tail = ReadTail(stream, 2048);
            if (IndexOf(tail, "%%EOF"u8) < 0)
                return Result.Fail("pdf_corrupt", "That PDF is truncated or damaged.");

            return Result.Good;
        }
        catch (Exception)
        {
            return Result.Fail("pdf_corrupt", "That PDF could not be read. It may be damaged.");
        }
    }

    /// <summary>
    /// A WebVTT track. The format is text, so there are no magic bytes to lean on beyond
    /// the required "WEBVTT" signature - but that signature is mandatory and a browser
    /// will refuse a file without it, so checking it here turns a silently dead subtitle
    /// track into an upload error the creator can act on.
    /// </summary>
    public static Result ValidateVtt(Stream stream)
    {
        try
        {
            var head = Read(stream, 1024);
            if (head.Length < 6) return Result.Fail("vtt_invalid", "That file is too small to be a captions track.");

            // A byte-order mark is permitted before the signature.
            var start = head.Length >= 3 && head[0] == 0xEF && head[1] == 0xBB && head[2] == 0xBF ? 3 : 0;
            var text = System.Text.Encoding.UTF8.GetString(head, start, head.Length - start);

            if (!text.StartsWith("WEBVTT", StringComparison.Ordinal))
                return Result.Fail("vtt_invalid", "A captions file must start with WEBVTT.");

            return Result.Good;
        }
        catch (Exception)
        {
            return Result.Fail("vtt_invalid", "That captions file could not be read.");
        }
    }

    private static string? SniffVideo(byte[] b)
    {
        // ISO base media: a ftyp box sits at the start, after its 4-byte length.
        if (b.Length >= 12 && b[4] == 'f' && b[5] == 't' && b[6] == 'y' && b[7] == 'p') return "mp4";

        // Matroska and WebM share the EBML magic.
        if (b.Length >= 4 && b[0] == 0x1A && b[1] == 0x45 && b[2] == 0xDF && b[3] == 0xA3) return "webm";

        if (b.Length >= 4 && b[0] == 'O' && b[1] == 'g' && b[2] == 'g' && b[3] == 'S') return "ogg";

        return null;
    }

    private static bool VideoMatches(string declared, string sniffed) => sniffed switch
    {
        // quicktime and mp4 are the same container; browsers label .mov either way.
        "mp4" => declared.Equals("video/mp4", StringComparison.OrdinalIgnoreCase)
                 || declared.Equals("video/quicktime", StringComparison.OrdinalIgnoreCase),
        "webm" => declared.Equals("video/webm", StringComparison.OrdinalIgnoreCase),
        "ogg" => declared.Equals("video/ogg", StringComparison.OrdinalIgnoreCase),
        _ => false,
    };

    /// <summary>
    /// Walks the top-level boxes. A playable MP4 needs both an index (<c>moov</c>) and the
    /// media itself (<c>mdat</c>), and every box length has to land inside the file - which
    /// is what a truncated upload fails.
    /// </summary>
    private static Result ValidateMp4(Stream stream)
    {
        stream.Position = 0;
        var length = stream.Length;
        long offset = 0;
        var header = new byte[16];
        bool sawMoov = false, sawMdat = false, sawFtyp = false;

        while (offset + 8 <= length)
        {
            stream.Position = offset;
            if (stream.Read(header, 0, 8) < 8) break;

            long size = BinaryPrimitives.ReadUInt32BigEndian(header);
            var name = System.Text.Encoding.ASCII.GetString(header, 4, 4);
            var headerSize = 8;

            if (size == 1)
            {
                if (stream.Read(header, 8, 8) < 8) break;
                size = (long)BinaryPrimitives.ReadUInt64BigEndian(header.AsSpan(8));
                headerSize = 16;
            }
            else if (size == 0)
            {
                size = length - offset;
            }

            if (size < headerSize || offset + size > length)
                return Result.Fail("video_corrupt", "That video is truncated.");

            if (name == "ftyp") sawFtyp = true;
            if (name == "moov") sawMoov = true;
            if (name == "mdat") sawMdat = true;

            offset += size;
        }

        stream.Position = 0;

        if (!sawFtyp) return Result.Fail("video_invalid", "That file is not a valid MP4.");
        if (!sawMoov) return Result.Fail("video_corrupt", "That video has no index and cannot be played.");
        if (!sawMdat) return Result.Fail("video_corrupt", "That video has no media data.");

        return Result.Good;
    }

    private static byte[] Read(Stream stream, int count)
    {
        stream.Position = 0;
        var buffer = new byte[(int)Math.Min(count, stream.Length)];
        stream.ReadExactly(buffer);
        stream.Position = 0;
        return buffer;
    }

    private static byte[] ReadTail(Stream stream, int count)
    {
        var size = (int)Math.Min(count, stream.Length);
        stream.Position = stream.Length - size;
        var buffer = new byte[size];
        stream.ReadExactly(buffer);
        stream.Position = 0;
        return buffer;
    }

    private static int IndexOf(byte[] haystack, ReadOnlySpan<byte> needle)
    {
        for (var i = 0; i + needle.Length <= haystack.Length; i++)
        {
            var match = true;
            for (var j = 0; j < needle.Length; j++)
            {
                if (haystack[i + j] != needle[j]) { match = false; break; }
            }
            if (match) return i;
        }
        return -1;
    }
}
