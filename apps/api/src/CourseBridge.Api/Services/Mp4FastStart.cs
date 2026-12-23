using System.Buffers.Binary;

namespace CourseBridge.Api.Services;

/// <summary>
/// Moves an MP4's <c>moov</c> index in front of its media data.
///
/// This is the difference between a video that streams and one that does not. A player
/// cannot decode anything until it has read <c>moov</c> - the table saying where every
/// frame lives - so when a recorder writes that table at the *end*, the browser has to
/// fetch the entire file before the first frame appears. Range requests do not help: there
/// is nothing to seek to until the index is in hand. Phones and screen recorders write
/// files this way by default.
///
/// Rewritten in-process rather than by shelling out to ffmpeg, which is not installed here.
/// Nothing is re-encoded: the media bytes are copied verbatim and only the index moves.
/// </summary>
public static class Mp4FastStart
{
    private record Atom(string Name, long Offset, long Size, int HeaderSize);

    /// <summary>Atoms that contain other atoms, and so must be walked into.</summary>
    private static readonly HashSet<string> Containers =
        ["moov", "trak", "mdia", "minf", "stbl", "edts", "mvex", "moof", "traf"];

    /// <summary>
    /// Rewrites the file in place if it would benefit. Returns true when it was changed.
    /// Any malformed input is left exactly as it was - a video that plays badly beats one
    /// this corrupted trying to improve it.
    /// </summary>
    public static bool TryRemux(string path, ILogger? logger = null)
    {
        try
        {
            List<Atom> atoms;
            using (var probe = File.OpenRead(path))
                atoms = ReadTopLevel(probe);

            var moov = atoms.FirstOrDefault(a => a.Name == "moov");
            var mdat = atoms.FirstOrDefault(a => a.Name == "mdat");

            // Nothing to do: not an MP4 we understand, or the index is already first.
            if (moov is null || mdat is null || moov.Offset < mdat.Offset) return false;

            byte[] moovData;
            using (var source = File.OpenRead(path))
            {
                source.Seek(moov.Offset, SeekOrigin.Begin);
                moovData = new byte[moov.Size];
                source.ReadExactly(moovData);
            }

            // Everything that sat before moov slides forward by exactly moov's length;
            // anything after it keeps its place, because moov left a hole the same size.
            if (!ShiftChunkOffsets(moovData, moov.HeaderSize, moov.Size, moov.Offset, logger))
                return false;

            var temp = path + ".faststart";
            using (var destination = File.Create(temp))
            using (var source = File.OpenRead(path))
            {
                // ftyp first, so the file is still identifiable.
                foreach (var atom in atoms.Where(a => a.Name == "ftyp"))
                    Copy(source, destination, atom.Offset, atom.Size);

                destination.Write(moovData);

                foreach (var atom in atoms.Where(a => a.Name is not ("ftyp" or "moov")))
                    Copy(source, destination, atom.Offset, atom.Size);
            }

            File.Move(temp, path, overwrite: true);
            logger?.LogInformation("Moved the moov atom to the front of {Path}", Path.GetFileName(path));
            return true;
        }
        catch (Exception ex)
        {
            logger?.LogWarning(ex, "Could not rewrite {Path} for streaming; left as uploaded", path);
            return false;
        }
    }

    /// <summary>True when the index sits after the media, so playback needs the whole file.</summary>
    public static bool NeedsRemux(string path)
    {
        try
        {
            using var file = File.OpenRead(path);
            var atoms = ReadTopLevel(file);
            var moov = atoms.FirstOrDefault(a => a.Name == "moov");
            var mdat = atoms.FirstOrDefault(a => a.Name == "mdat");
            return moov is not null && mdat is not null && moov.Offset > mdat.Offset;
        }
        catch
        {
            return false;
        }
    }

    private static List<Atom> ReadTopLevel(Stream file)
    {
        var atoms = new List<Atom>();
        long offset = 0;
        var header = new byte[16];

        while (offset < file.Length)
        {
            file.Seek(offset, SeekOrigin.Begin);
            if (file.Read(header, 0, 8) < 8) break;

            long size = BinaryPrimitives.ReadUInt32BigEndian(header);
            var name = System.Text.Encoding.ASCII.GetString(header, 4, 4);
            var headerSize = 8;

            if (size == 1)
            {
                // 64-bit length, carried in the eight bytes after the name.
                if (file.Read(header, 8, 8) < 8) break;
                size = (long)BinaryPrimitives.ReadUInt64BigEndian(header.AsSpan(8));
                headerSize = 16;
            }
            else if (size == 0)
            {
                // Runs to the end of the file.
                size = file.Length - offset;
            }

            if (size < headerSize || offset + size > file.Length) break;

            atoms.Add(new Atom(name, offset, size, headerSize));
            offset += size;
        }

        return atoms;
    }

    /// <summary>
    /// Adds the shift to every chunk offset in the index. These point at absolute positions
    /// in the file, so moving the media invalidates all of them - which is why this cannot
    /// be done by simply reordering the bytes.
    /// </summary>
    private static bool ShiftChunkOffsets(
        byte[] moov, int headerSize, long moovSize, long moovOldOffset, ILogger? logger)
    {
        var patched = 0;

        void Walk(int start, int end)
        {
            var cursor = start;
            while (cursor + 8 <= end)
            {
                long size = BinaryPrimitives.ReadUInt32BigEndian(moov.AsSpan(cursor));
                var name = System.Text.Encoding.ASCII.GetString(moov, cursor + 4, 4);
                var boxHeader = 8;

                if (size == 1)
                {
                    if (cursor + 16 > end) return;
                    size = (long)BinaryPrimitives.ReadUInt64BigEndian(moov.AsSpan(cursor + 8));
                    boxHeader = 16;
                }
                else if (size == 0)
                {
                    size = end - cursor;
                }

                if (size < boxHeader || cursor + size > end) return;

                var body = cursor + boxHeader;

                if (name is "stco" or "co64")
                {
                    // version/flags, then a count, then that many offsets.
                    var count = (int)BinaryPrimitives.ReadUInt32BigEndian(moov.AsSpan(body + 4));
                    var entries = body + 8;
                    var wide = name == "co64";
                    var width = wide ? 8 : 4;

                    if (entries + (long)count * width > cursor + size) return;

                    for (var i = 0; i < count; i++)
                    {
                        var at = entries + i * width;
                        if (wide)
                        {
                            var value = (long)BinaryPrimitives.ReadUInt64BigEndian(moov.AsSpan(at));
                            if (value < moovOldOffset)
                                BinaryPrimitives.WriteUInt64BigEndian(moov.AsSpan(at), (ulong)(value + moovSize));
                        }
                        else
                        {
                            var value = BinaryPrimitives.ReadUInt32BigEndian(moov.AsSpan(at));
                            if (value < moovOldOffset)
                                BinaryPrimitives.WriteUInt32BigEndian(moov.AsSpan(at), (uint)(value + moovSize));
                        }
                    }

                    patched++;
                }
                else if (Containers.Contains(name))
                {
                    Walk(body, cursor + (int)size);
                }

                cursor += (int)size;
            }
        }

        Walk(headerSize, moov.Length);

        if (patched == 0)
        {
            logger?.LogWarning("No chunk offset table found; leaving the file alone");
            return false;
        }

        return true;
    }

    private static void Copy(Stream source, Stream destination, long offset, long length)
    {
        source.Seek(offset, SeekOrigin.Begin);
        var buffer = new byte[81920];
        var remaining = length;

        while (remaining > 0)
        {
            var read = source.Read(buffer, 0, (int)Math.Min(buffer.Length, remaining));
            if (read <= 0) break;
            destination.Write(buffer, 0, read);
            remaining -= read;
        }
    }
}

/// <summary>
/// Repairs videos that were uploaded before the remux existed. Runs once at startup and
/// skips anything already in order, so the normal cost is a few bytes read per file.
/// </summary>
public class VideoFastStartSweeper(IWebHostEnvironment env, ILogger<VideoFastStartSweeper> logger)
    : IHostedService
{
    public Task StartAsync(CancellationToken ct)
    {
        // Off the startup path: a large library should not delay the port opening.
        _ = Task.Run(() => Sweep(ct), ct);
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken ct) => Task.CompletedTask;

    private void Sweep(CancellationToken ct)
    {
        try
        {
            var webRoot = env.WebRootPath ?? Path.Combine(env.ContentRootPath, "wwwroot");
            var directory = Path.Combine(webRoot, "uploads", "videos");
            if (!Directory.Exists(directory)) return;

            var fixedCount = 0;

            foreach (var path in Directory.EnumerateFiles(directory))
            {
                if (ct.IsCancellationRequested) return;

                var extension = Path.GetExtension(path);
                if (!extension.Equals(".mp4", StringComparison.OrdinalIgnoreCase)
                    && !extension.Equals(".mov", StringComparison.OrdinalIgnoreCase)) continue;

                if (Mp4FastStart.NeedsRemux(path) && Mp4FastStart.TryRemux(path, logger)) fixedCount++;
            }

            if (fixedCount > 0)
                logger.LogInformation("Made {Count} existing video(s) streamable", fixedCount);
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Video sweep did not finish");
        }
    }
}
