using CourseBridge.Api.Configuration;
using CourseBridge.Domain.Entities;
using CourseBridge.Domain.Enums;
using CourseBridge.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace CourseBridge.Api.Services;

/// <summary>
/// Turns queued lesson videos into caption tracks, one at a time, in the background.
///
/// Off the request path deliberately: recognising twenty minutes of speech takes far
/// longer than a creator will hold a save button for, and the upload must succeed whether
/// or not the transcription does.
///
/// The result is written as an ordinary Captions resource, so every reader - the player,
/// the transcript panel, the editor - treats a generated track exactly like one a creator
/// uploaded. Nothing downstream knows the difference.
/// </summary>
public class TranscriptionSweeper(
    IServiceProvider services,
    ILogger<TranscriptionSweeper> logger)
    : BackgroundService
{
    private static readonly TimeSpan Idle = TimeSpan.FromSeconds(30);

    /// <summary>
    /// A video that fails three times is not going to start working. Stopping protects
    /// the bill as much as the logs: every attempt is a paid call.
    /// </summary>
    private const int MaxAttempts = 3;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                var worked = await RunOnceAsync(stoppingToken);
                // Only pause when there was nothing to do, so a backlog drains promptly.
                if (!worked) await Task.Delay(Idle, stoppingToken);
            }
            catch (OperationCanceledException)
            {
                return;
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Transcription sweep failed");
                await Task.Delay(Idle, stoppingToken);
            }
        }
    }

    private async Task<bool> RunOnceAsync(CancellationToken ct)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<CourseBridgeDbContext>();
        var settings = scope.ServiceProvider.GetRequiredService<PlatformSettings>();
        var transcriber = scope.ServiceProvider.GetRequiredService<DeepgramTranscriber>();
        var storage = scope.ServiceProvider.GetRequiredService<IFileStorage>();

        // Both switches are read every pass, so turning the feature off in the admin
        // screen stops the next job rather than only new ones.
        if (!await settings.GetBoolAsync(SettingKeys.TranscriptionEnabled, ct)) return false;
        if (!transcriber.Configured) return false;

        var lesson = await db.Lessons
            .Include(l => l.Resources)
            .Where(l => l.TranscriptionStatus == TranscriptionStatus.Queued
                        && l.TranscriptionAttempts < MaxAttempts)
            .OrderBy(l => l.TranscriptionAttempts)
            .FirstOrDefaultAsync(ct);

        if (lesson is null) return false;

        // A track that arrived while this was waiting in the queue wins. A creator's own
        // captions are never replaced by a generated one.
        if (lesson.Resources.Any(r => r.Kind == LessonResourceKind.Captions))
        {
            lesson.TranscriptionStatus = TranscriptionStatus.None;
            await db.SaveChangesAsync(ct);
            return true;
        }

        if (string.IsNullOrWhiteSpace(lesson.VideoUrl))
        {
            lesson.TranscriptionStatus = TranscriptionStatus.None;
            await db.SaveChangesAsync(ct);
            return true;
        }

        var maxMinutes = await settings.GetIntAsync(SettingKeys.TranscriptionMaxMinutes, ct);
        if (lesson.DurationSeconds > maxMinutes * 60)
        {
            lesson.TranscriptionStatus = TranscriptionStatus.Failed;
            lesson.TranscriptionError =
                $"This video is longer than the {maxMinutes} minute limit for automatic captions.";
            await db.SaveChangesAsync(ct);
            return true;
        }

        lesson.TranscriptionStatus = TranscriptionStatus.Running;
        lesson.TranscriptionAttempts++;
        await db.SaveChangesAsync(ct);

        // Resolved rather than used raw: object storage hands back a signed URL, which is
        // the form the transcription service has to be given.
        var mediaUrl = storage.ResolveUrl(lesson.VideoUrl) ?? lesson.VideoUrl;
        var result = await transcriber.TranscribeAsync(mediaUrl, ct);

        if (!result.Ok || string.IsNullOrWhiteSpace(result.Vtt))
        {
            lesson.TranscriptionStatus = lesson.TranscriptionAttempts >= MaxAttempts
                ? TranscriptionStatus.Failed
                // Short of the limit it goes back in the queue to be picked up again.
                : TranscriptionStatus.Queued;
            lesson.TranscriptionError = result.Error;
            await db.SaveChangesAsync(ct);
            logger.LogWarning("Transcription for lesson {Lesson} failed: {Error}", lesson.Id, result.Error);
            return true;
        }

        var stored = await storage.SaveTextAsync(result.Vtt, "captions", ".vtt", "text/vtt", ct);

        db.LessonResources.Add(new LessonResource
        {
            LessonId = lesson.Id,
            Kind = LessonResourceKind.Captions,
            Title = "Captions (generated)",
            Url = stored.Url,
            SizeBytes = stored.SizeBytes,
        });

        lesson.TranscriptionStatus = TranscriptionStatus.Ready;
        lesson.TranscriptionError = null;
        lesson.TranscribedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);

        logger.LogInformation("Captions generated for lesson {Lesson}", lesson.Id);
        return true;
    }
}
