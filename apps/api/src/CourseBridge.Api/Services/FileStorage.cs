namespace CourseBridge.Api.Services;

public record StoredFile(string Url, string FileName, long SizeBytes, string ContentType);

public interface IFileStorage
{
    Task<StoredFile> SaveAsync(IFormFile file, string folder, CancellationToken ct = default);

    /// <summary>
    /// Stores text the server generated rather than a file somebody uploaded - a caption
    /// track produced by speech recognition, for instance. Separate from
    /// <see cref="SaveAsync"/> because wrapping a string in a fake IFormFile to reuse it
    /// would be the longer way round.
    /// </summary>
    Task<StoredFile> SaveTextAsync(
        string content, string folder, string extension, string contentType,
        CancellationToken ct = default);

    bool Delete(string url);

    /// <summary>
    /// The address to hand a browser for a stored file, resolved at read time.
    ///
    /// Local storage returns the path unchanged. Object storage can return a signed URL
    /// that stops working after a while, which is the only way paid lesson media is
    /// actually protected rather than merely unguessable.
    /// </summary>
    string? ResolveUrl(string? url) => url;
}

/// <summary>
/// Saves uploads under wwwroot/uploads so they are served as static files. The interface is
/// the seam to swap in S3 / Azure Blob without touching the controllers.
/// </summary>
public class LocalFileStorage(IWebHostEnvironment env, ILogger<LocalFileStorage> logger) : IFileStorage
{
    private const string Root = "uploads";

    public async Task<StoredFile> SaveAsync(IFormFile file, string folder, CancellationToken ct = default)
    {
        var webRoot = env.WebRootPath ?? Path.Combine(env.ContentRootPath, "wwwroot");
        var safeFolder = string.Concat(folder.Where(c => char.IsLetterOrDigit(c) || c is '-' or '_' or '/'));
        var directory = Path.Combine(webRoot, Root, safeFolder);
        Directory.CreateDirectory(directory);

        var extension = Path.GetExtension(file.FileName);
        var name = $"{Guid.NewGuid():N}{extension}";
        var fullPath = Path.Combine(directory, name);

        await using (var stream = File.Create(fullPath))
        {
            await file.CopyToAsync(stream, ct);
        }

        // An MP4 whose index sits at the end cannot be streamed - the browser has to pull
        // the whole file before the first frame. Phones and screen recorders produce those
        // by default, so the fix belongs here, once, rather than in every player.
        if (extension.Equals(".mp4", StringComparison.OrdinalIgnoreCase)
            || extension.Equals(".mov", StringComparison.OrdinalIgnoreCase))
        {
            Mp4FastStart.TryRemux(fullPath, logger);
        }

        var size = new FileInfo(fullPath).Length;
        var url = $"/{Root}/{safeFolder}/{name}".Replace("//", "/");
        logger.LogInformation("Stored upload {Url} ({Size} bytes)", url, size);
        return new StoredFile(url, file.FileName, size, file.ContentType);
    }

    public async Task<StoredFile> SaveTextAsync(
        string content, string folder, string extension, string contentType,
        CancellationToken ct = default)
    {
        var webRoot = env.WebRootPath ?? Path.Combine(env.ContentRootPath, "wwwroot");
        var safeFolder = string.Concat(folder.Where(c => char.IsLetterOrDigit(c) || c is '-' or '_' or '/'));
        var directory = Path.Combine(webRoot, Root, safeFolder);
        Directory.CreateDirectory(directory);

        var name = $"{Guid.NewGuid():N}{extension}";
        var fullPath = Path.Combine(directory, name);
        await File.WriteAllTextAsync(fullPath, content, ct);

        var size = new FileInfo(fullPath).Length;
        var url = $"/{Root}/{safeFolder}/{name}".Replace("//", "/");
        logger.LogInformation("Stored generated file {Url} ({Size} bytes)", url, size);
        return new StoredFile(url, name, size, contentType);
    }

    public bool Delete(string url)
    {
        var webRoot = env.WebRootPath ?? Path.Combine(env.ContentRootPath, "wwwroot");
        var relative = url.TrimStart('/');
        var fullPath = Path.Combine(webRoot, relative);

        // Refuse anything that escapes the uploads directory.
        var uploadsRoot = Path.GetFullPath(Path.Combine(webRoot, Root));
        if (!Path.GetFullPath(fullPath).StartsWith(uploadsRoot, StringComparison.Ordinal)) return false;
        if (!File.Exists(fullPath)) return false;

        File.Delete(fullPath);
        return true;
    }
}
