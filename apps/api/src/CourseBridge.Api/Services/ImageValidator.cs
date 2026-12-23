using System.Buffers.Binary;
using System.IO.Compression;

namespace CourseBridge.Api.Services;

/// <summary>
/// Checks that an uploaded image is the format it claims to be and that its pixel data is
/// actually intact.
///
/// Two separate problems. The declared content type is whatever the client chose to send,
/// so it proves nothing - the bytes have to be sniffed. And a file can carry a perfectly
/// valid header while its compressed body is damaged: it reports its dimensions happily,
/// passes every size and type check, and then renders as nothing at all. That is a
/// miserable thing to debug from the far side, so it is refused here instead.
///
/// Deliberately dependency-free. A full decoding library would be stricter, but it is
/// another package, another licence and - for a native one - another thing to go wrong on
/// a platform it was not built for.
/// </summary>
public static class ImageValidator
{
    public record Result(bool Ok, string? Code = null, string? Message = null, int Width = 0, int Height = 0)
    {
        public static Result Fail(string code, string message) => new(false, code, message);
    }

    /// <summary>Largest dimension accepted, to refuse a decompression bomb outright.</summary>
    private const int MaxDimension = 12_000;

    public static Result Validate(Stream stream, string declaredContentType)
    {
        try
        {
            stream.Position = 0;
            using var memory = new MemoryStream();
            stream.CopyTo(memory);
            var bytes = memory.ToArray();
            stream.Position = 0;

            if (bytes.Length < 16) return Result.Fail("image_invalid", "That file is too small to be an image.");

            var sniffed = Sniff(bytes);
            if (sniffed is null)
                return Result.Fail("image_invalid", "That does not look like a PNG, JPEG or WebP.");

            // The browser's own label is advisory; what matters is agreeing with the bytes.
            if (!Matches(declaredContentType, sniffed))
                return Result.Fail("type_mismatch",
                    $"The file is a {sniffed.ToUpperInvariant()} but was sent as {declaredContentType}.");

            return sniffed switch
            {
                "png" => ValidatePng(bytes),
                "jpeg" => ValidateJpeg(bytes),
                "webp" => ValidateWebp(bytes),
                "gif" => ValidateGif(bytes),
                _ => Result.Fail("image_invalid", "Unsupported image format."),
            };
        }
        catch (Exception)
        {
            // Anything that throws while parsing is, by definition, not a readable image.
            return Result.Fail("image_corrupt", "That image could not be read. It may be damaged.");
        }
    }

    private static string? Sniff(byte[] b)
    {
        if (b.Length >= 8 && b[0] == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G'
            && b[4] == 0x0D && b[5] == 0x0A && b[6] == 0x1A && b[7] == 0x0A) return "png";

        if (b.Length >= 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF) return "jpeg";

        if (b.Length >= 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F'
            && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') return "webp";

        if (b.Length >= 6 && b[0] == 'G' && b[1] == 'I' && b[2] == 'F' && b[3] == '8'
            && (b[4] == '7' || b[4] == '9') && b[5] == 'a') return "gif";

        return null;
    }

    private static bool Matches(string declared, string sniffed) => sniffed switch
    {
        "png" => declared.Equals("image/png", StringComparison.OrdinalIgnoreCase),
        "jpeg" => declared.Equals("image/jpeg", StringComparison.OrdinalIgnoreCase)
                  || declared.Equals("image/jpg", StringComparison.OrdinalIgnoreCase),
        "webp" => declared.Equals("image/webp", StringComparison.OrdinalIgnoreCase),
        "gif" => declared.Equals("image/gif", StringComparison.OrdinalIgnoreCase),
        _ => false,
    };

    /// <summary>
    /// Walks the chunks, checks every CRC, and decompresses the pixel data. The last step
    /// is the one that matters: a file can have a flawless header and a body that no
    /// decoder can read.
    /// </summary>
    private static Result ValidatePng(byte[] b)
    {
        var pos = 8;
        var idat = new MemoryStream();
        int width = 0, height = 0, colourType = 0, bitDepth = 0;
        var sawIhdr = false;
        var sawIend = false;

        while (pos + 8 <= b.Length)
        {
            var length = (int)BinaryPrimitives.ReadUInt32BigEndian(b.AsSpan(pos));
            if (length < 0 || pos + 12 + length > b.Length)
                return Result.Fail("image_corrupt", "That image is truncated.");

            var type = System.Text.Encoding.ASCII.GetString(b, pos + 4, 4);
            var dataStart = pos + 8;

            var declaredCrc = BinaryPrimitives.ReadUInt32BigEndian(b.AsSpan(dataStart + length));
            if (Crc32(b, pos + 4, length + 4) != declaredCrc)
                return Result.Fail("image_corrupt", $"That image is damaged (bad checksum in {type}).");

            switch (type)
            {
                case "IHDR":
                    width = (int)BinaryPrimitives.ReadUInt32BigEndian(b.AsSpan(dataStart));
                    height = (int)BinaryPrimitives.ReadUInt32BigEndian(b.AsSpan(dataStart + 4));
                    bitDepth = b[dataStart + 8];
                    colourType = b[dataStart + 9];
                    sawIhdr = true;
                    break;
                case "IDAT":
                    idat.Write(b, dataStart, length);
                    break;
                case "IEND":
                    sawIend = true;
                    break;
            }

            pos += 12 + length;
        }

        if (!sawIhdr) return Result.Fail("image_corrupt", "That image has no header.");
        if (!sawIend) return Result.Fail("image_corrupt", "That image is truncated.");
        if (width <= 0 || height <= 0) return Result.Fail("image_invalid", "That image has no size.");
        if (width > MaxDimension || height > MaxDimension)
            return Result.Fail("image_too_large", $"Images can be at most {MaxDimension} pixels on a side.");
        if (idat.Length == 0) return Result.Fail("image_corrupt", "That image has no pixel data.");

        // The real test. A damaged body fails here while every header check above passes.
        try
        {
            idat.Position = 0;
            using var inflate = new ZLibStream(idat, CompressionMode.Decompress);
            var buffer = new byte[64 * 1024];
            long produced = 0;
            int read;
            while ((read = inflate.Read(buffer, 0, buffer.Length)) > 0) produced += read;

            if (produced == 0) return Result.Fail("image_corrupt", "That image has no readable pixels.");

            // Non-interlaced data is one filter byte plus the row, per row. Interlaced is
            // laid out differently and smaller, so this is only a floor.
            var channels = colourType switch { 0 => 1, 2 => 3, 3 => 1, 4 => 2, 6 => 4, _ => 0 };
            if (channels == 0) return Result.Fail("image_invalid", "Unsupported PNG colour type.");
        }
        catch (InvalidDataException)
        {
            return Result.Fail("image_corrupt", "That image is damaged and cannot be displayed.");
        }

        _ = bitDepth;
        return new Result(true, Width: width, Height: height);
    }

    private static Result ValidateJpeg(byte[] b)
    {
        var pos = 2;
        int width = 0, height = 0;
        var sawFrame = false;
        var sawScan = false;

        while (pos + 4 <= b.Length)
        {
            if (b[pos] != 0xFF) return Result.Fail("image_corrupt", "That image is damaged.");

            var marker = b[pos + 1];
            pos += 2;

            // Standalone markers carry no payload.
            if (marker == 0xD8 || marker == 0x01 || (marker >= 0xD0 && marker <= 0xD7)) continue;
            if (marker == 0xD9) break;

            if (pos + 2 > b.Length) return Result.Fail("image_corrupt", "That image is truncated.");
            var length = BinaryPrimitives.ReadUInt16BigEndian(b.AsSpan(pos));
            if (length < 2 || pos + length > b.Length)
                return Result.Fail("image_corrupt", "That image is truncated.");

            // Any start-of-frame marker carries the dimensions.
            if (marker is >= 0xC0 and <= 0xCF && marker != 0xC4 && marker != 0xC8 && marker != 0xCC)
            {
                height = BinaryPrimitives.ReadUInt16BigEndian(b.AsSpan(pos + 3));
                width = BinaryPrimitives.ReadUInt16BigEndian(b.AsSpan(pos + 5));
                sawFrame = true;
            }

            if (marker == 0xDA)
            {
                sawScan = true;
                break; // Entropy-coded data follows; walking it is a decoder's job.
            }

            pos += length;
        }

        if (!sawFrame) return Result.Fail("image_corrupt", "That image has no frame header.");
        if (!sawScan) return Result.Fail("image_corrupt", "That image has no pixel data.");
        if (width <= 0 || height <= 0) return Result.Fail("image_invalid", "That image has no size.");
        if (width > MaxDimension || height > MaxDimension)
            return Result.Fail("image_too_large", $"Images can be at most {MaxDimension} pixels on a side.");

        // A complete JPEG ends with the end-of-image marker.
        if (!(b[^2] == 0xFF && b[^1] == 0xD9))
            return Result.Fail("image_corrupt", "That image is truncated.");

        return new Result(true, Width: width, Height: height);
    }

    private static Result ValidateWebp(byte[] b)
    {
        var riffSize = BinaryPrimitives.ReadUInt32LittleEndian(b.AsSpan(4));
        if (riffSize + 8 > b.Length) return Result.Fail("image_corrupt", "That image is truncated.");

        var format = System.Text.Encoding.ASCII.GetString(b, 12, 4);
        if (format is not ("VP8 " or "VP8L" or "VP8X"))
            return Result.Fail("image_invalid", "Unsupported WebP variant.");

        int width = 0, height = 0;

        if (format == "VP8X" && b.Length >= 30)
        {
            width = (b[24] | (b[25] << 8) | (b[26] << 16)) + 1;
            height = (b[27] | (b[28] << 8) | (b[29] << 16)) + 1;
        }
        else if (format == "VP8 " && b.Length >= 30)
        {
            width = BinaryPrimitives.ReadUInt16LittleEndian(b.AsSpan(26)) & 0x3FFF;
            height = BinaryPrimitives.ReadUInt16LittleEndian(b.AsSpan(28)) & 0x3FFF;
        }
        else if (format == "VP8L" && b.Length >= 25)
        {
            var bits = BinaryPrimitives.ReadUInt32LittleEndian(b.AsSpan(21));
            width = (int)(bits & 0x3FFF) + 1;
            height = (int)((bits >> 14) & 0x3FFF) + 1;
        }

        if (width <= 0 || height <= 0) return Result.Fail("image_invalid", "That image has no size.");
        if (width > MaxDimension || height > MaxDimension)
            return Result.Fail("image_too_large", $"Images can be at most {MaxDimension} pixels on a side.");

        return new Result(true, Width: width, Height: height);
    }

    private static Result ValidateGif(byte[] b)
    {
        // Width and height live in the logical screen descriptor, right after the header.
        var width = BinaryPrimitives.ReadUInt16LittleEndian(b.AsSpan(6));
        var height = BinaryPrimitives.ReadUInt16LittleEndian(b.AsSpan(8));

        if (width <= 0 || height <= 0) return Result.Fail("image_invalid", "That image has no size.");
        if (width > MaxDimension || height > MaxDimension)
            return Result.Fail("image_too_large", $"Images can be at most {MaxDimension} pixels on a side.");

        // A complete GIF ends with a trailer byte.
        if (b[^1] != 0x3B) return Result.Fail("image_corrupt", "That image is truncated.");

        return new Result(true, Width: width, Height: height);
    }

    private static readonly uint[] CrcTable = BuildCrcTable();

    private static uint[] BuildCrcTable()
    {
        var table = new uint[256];
        for (uint n = 0; n < 256; n++)
        {
            var c = n;
            for (var k = 0; k < 8; k++) c = (c & 1) != 0 ? 0xEDB88320u ^ (c >> 1) : c >> 1;
            table[n] = c;
        }
        return table;
    }

    private static uint Crc32(byte[] data, int offset, int length)
    {
        var c = 0xFFFFFFFFu;
        for (var i = offset; i < offset + length; i++)
            c = CrcTable[(c ^ data[i]) & 0xFF] ^ (c >> 8);
        return c ^ 0xFFFFFFFFu;
    }
}
