using Amazon.S3;
using Amazon.S3.Model;
using CourseBridge.Api.Configuration;

namespace CourseBridge.Api.Services;

/// <summary>
/// Uploads to an S3-compatible object store. Written against Garage, which is the reason
/// for a couple of the choices here, but nothing is Garage-specific: MinIO, Ceph RGW,
/// Backblaze B2 and AWS itself all speak the same subset.
///
/// Why this works for video: the store answers byte-range requests itself, so a browser
/// still streams a lesson in chunks and the API is no longer in the path for media bytes at
/// all. That is strictly better than serving from wwwroot, where every byte of every video
/// went through the application.
/// </summary>
public class S3FileStorage(
    IAmazonS3 client,
    StorageOptions options,
    ILogger<S3FileStorage> logger) : IFileStorage
{
    public async Task<StoredFile> SaveAsync(IFormFile file, string folder, CancellationToken ct = default)
    {
        var safeFolder = string.Concat(folder.Where(c => char.IsLetterOrDigit(c) || c is '-' or '_' or '/'));
        var extension = Path.GetExtension(file.FileName);
        var key = $"{options.KeyPrefix}{safeFolder}/{Guid.NewGuid():N}{extension}".TrimStart('/');

        // Buffered to disk first, for two reasons: the MP4 remux needs to seek around the
        // file, and a PutObject wants a known length rather than a forward-only stream.
        var temp = Path.Combine(Path.GetTempPath(), $"cb-{Guid.NewGuid():N}{extension}");

        try
        {
            await using (var staging = File.Create(temp))
            {
                await file.CopyToAsync(staging, ct);
            }

            if (extension.Equals(".mp4", StringComparison.OrdinalIgnoreCase)
                || extension.Equals(".mov", StringComparison.OrdinalIgnoreCase))
            {
                Mp4FastStart.TryRemux(temp, logger);
            }

            var size = new FileInfo(temp).Length;

            await using (var upload = File.OpenRead(temp))
            {
                await client.PutObjectAsync(new PutObjectRequest
                {
                    BucketName = options.Bucket,
                    Key = key,
                    InputStream = upload,
                    ContentType = file.ContentType,
                    DisablePayloadSigning = options.SkipPayloadSigning,
                }, ct);
            }

            logger.LogInformation("Stored {Key} in {Bucket} ({Size} bytes)", key, options.Bucket, size);
            return new StoredFile(UrlFor(key), file.FileName, size, file.ContentType);
        }
        finally
        {
            try { File.Delete(temp); } catch { /* a leftover temp file is not worth failing on */ }
        }
    }

    /// <summary>
    /// Signs a stored URL so it expires, when the deployment asks for that. Signing is
    /// local HMAC work - no call to the store - so doing it per DTO is cheap.
    /// </summary>
    public string? ResolveUrl(string? url)
    {
        if (string.IsNullOrWhiteSpace(url) || !options.PresignMedia) return url;

        // Anything not ours - a dicebear avatar, say - is left exactly as it is.
        var key = KeyFrom(url);
        if (key is null) return url;

        try
        {
            var signed = client.GetPreSignedURL(new GetPreSignedUrlRequest
            {
                BucketName = options.Bucket,
                Key = key,
                Verb = HttpVerb.GET,
                Expires = DateTime.UtcNow.AddMinutes(options.PresignLifetimeMinutes),
            });

            // The SDK writes https into a presigned URL even when the endpoint is plain
            // HTTP, and the browser then cannot connect at all. Correcting the scheme is
            // safe: SigV4 signs the host, path and query, never the scheme.
            if (options.ServiceUrl.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
                && signed.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            {
                signed = string.Concat("http://", signed.AsSpan("https://".Length));
            }

            return signed;
        }
        catch (Exception ex)
        {
            // A URL that cannot be signed is better served unsigned than not at all.
            logger.LogWarning(ex, "Could not sign {Key}", key);
            return url;
        }
    }

    public async Task<StoredFile> SaveTextAsync(
        string content, string folder, string extension, string contentType,
        CancellationToken ct = default)
    {
        var safeFolder = string.Concat(folder.Where(c => char.IsLetterOrDigit(c) || c is '-' or '_' or '/'));
        var key = $"{options.KeyPrefix}{safeFolder}/{Guid.NewGuid():N}{extension}".TrimStart('/');
        var bytes = System.Text.Encoding.UTF8.GetBytes(content);

        // Small and already in memory, so no staging file is needed here.
        using var stream = new MemoryStream(bytes);
        await client.PutObjectAsync(new PutObjectRequest
        {
            BucketName = options.Bucket,
            Key = key,
            InputStream = stream,
            ContentType = contentType,
            DisablePayloadSigning = options.SkipPayloadSigning,
        }, ct);

        logger.LogInformation("Stored generated {Key} in {Bucket} ({Size} bytes)", key, options.Bucket, bytes.Length);
        return new StoredFile(UrlFor(key), Path.GetFileName(key), bytes.Length, contentType);
    }

    public bool Delete(string url)
    {
        var key = KeyFrom(url);
        if (key is null) return false;

        try
        {
            client.DeleteObjectAsync(new DeleteObjectRequest
            {
                BucketName = options.Bucket,
                Key = key,
            }).GetAwaiter().GetResult();

            return true;
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Could not delete {Key}", key);
            return false;
        }
    }

    /// <summary>
    /// The address handed to the browser. A public base URL - Garage's own web endpoint, or
    /// a CDN in front of it - keeps these stable and cacheable, which matters for video.
    /// </summary>
    private string UrlFor(string key) =>
        $"{options.PublicBaseUrl.TrimEnd('/')}/{key}";

    private string? KeyFrom(string url)
    {
        var baseUrl = options.PublicBaseUrl.TrimEnd('/');
        if (url.StartsWith(baseUrl, StringComparison.OrdinalIgnoreCase))
            return url[(baseUrl.Length + 1)..];

        // A relative path left over from the local-disk era.
        return url.StartsWith('/') ? url.TrimStart('/') : null;
    }
}
