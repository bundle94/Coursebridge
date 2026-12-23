using CourseBridge.Domain.Entities;
using CourseBridge.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace CourseBridge.Api.Services;

/// <summary>
/// Sends the optional, event-driven emails - the ones a user can switch off in Settings.
///
/// Every method is best-effort: a notification that fails must never roll back the action
/// that triggered it, so the mail goes out after the data is already saved and any failure
/// is logged rather than thrown.
/// </summary>
public class NotificationMailer(
    CourseBridgeDbContext db,
    IEmailSender email,
    ILogger<NotificationMailer> logger)
{
    /// <summary>Tells a creator what happened to the course they submitted.</summary>
    public Task CourseDecisionAsync(Guid creatorId, string courseTitle, string decision, string? note, CancellationToken ct = default) =>
        SendAsync(creatorId, p => p.EmailOnCourseDecision,
            $"Your course \"{courseTitle}\" was reviewed",
            EmailTemplates.CourseDecision(courseTitle, decision, note), ct);

    /// <summary>Tells a creator a student has rated one of their courses.</summary>
    public Task NewCourseReviewAsync(Guid creatorId, string courseTitle, int rating, string? body, CancellationToken ct = default) =>
        SendAsync(creatorId, p => p.EmailOnNewCourseReview,
            $"New review on \"{courseTitle}\"",
            EmailTemplates.NewCourseReview(courseTitle, rating, body), ct);

    /// <summary>
    /// Tells someone they have a message waiting. Sent only when they are not connected -
    /// see <see cref="ChatPresence"/> - so it never duplicates what the app already showed.
    /// </summary>
    public Task NewMessageAsync(Guid recipientId, string senderName, Guid threadId, CancellationToken ct = default) =>
        SendAsync(recipientId, p => p.EmailOnNewMessage,
            $"{senderName} sent you a message",
            EmailTemplates.NewMessage(senderName, threadId), ct);

    /// <summary>
    /// Tells one enrolled student about a class that has just been scheduled, with the
    /// start time written in that student's own timezone rather than the server's.
    /// </summary>
    public Task LiveClassScheduledAsync(
        Guid studentId, string courseTitle, string classTitle, DateTimeOffset startsAt, CancellationToken ct = default) =>
        SendAsync(studentId, p => p.EmailOnLiveClassScheduled,
            _ => $"New class: {classTitle}",
            p => EmailTemplates.LiveClassScheduled(courseTitle, classTitle, LocalWhen(startsAt, p.TimeZoneId)), ct);

    /// <summary>Formats an instant in a named zone, falling back to UTC for an unknown id.</summary>
    private static string LocalWhen(DateTimeOffset instant, string timeZoneId)
    {
        var zone = TimeZoneInfo.TryFindSystemTimeZoneById(timeZoneId, out var found)
            ? found
            : TimeZoneInfo.Utc;

        var local = TimeZoneInfo.ConvertTime(instant, zone);
        return $"{local:dddd d MMMM, HH:mm} ({zone.Id})";
    }

    /// <summary>
    /// Looks up the recipient, honours their switch for this kind of mail, and sends.
    /// A user with no preferences row yet gets the defaults, which are all on.
    /// </summary>
    private Task SendAsync(
        Guid userId, Func<UserPreferences, bool> wants, string subject, string body, CancellationToken ct) =>
        SendAsync(userId, wants, _ => subject, _ => body, ct);

    /// <summary>As above, for mail whose wording depends on the recipient's own preferences.</summary>
    private async Task SendAsync(
        Guid userId,
        Func<UserPreferences, bool> wants,
        Func<UserPreferences, string> subject,
        Func<UserPreferences, string> body,
        CancellationToken ct)
    {
        try
        {
            var recipient = await db.Users.AsNoTracking()
                .Where(u => u.Id == userId && u.IsActive)
                .Select(u => new { u.Email })
                .FirstOrDefaultAsync(ct);

            if (recipient is null) return;

            var prefs = await db.UserPreferences.AsNoTracking()
                .FirstOrDefaultAsync(p => p.UserId == userId, ct)
                ?? new UserPreferences { UserId = userId };

            if (!wants(prefs)) return;

            await email.SendAsync(recipient.Email, subject(prefs), body(prefs), ct);
        }
        catch (Exception ex)
        {
            // The action itself already succeeded. Losing the email is not worth failing it.
            logger.LogWarning(ex, "Notification email to {UserId} failed", userId);
        }
    }
}
