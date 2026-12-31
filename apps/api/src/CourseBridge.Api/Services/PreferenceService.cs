using CourseBridge.Api.Contracts;
using CourseBridge.Domain.Entities;
using CourseBridge.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace CourseBridge.Api.Services;

/// <summary>
/// Per-user settings. Rows are created on first read rather than at sign-up, so defaults
/// live in one place and accounts created before a preference existed still work.
/// </summary>
public class PreferenceService(CourseBridgeDbContext db)
{
    public async Task<UserPreferences> ForAsync(Guid userId, CancellationToken ct = default)
    {
        var existing = await db.UserPreferences.FirstOrDefaultAsync(p => p.UserId == userId, ct);
        if (existing is not null) return existing;

        var created = new UserPreferences { UserId = userId };
        db.UserPreferences.Add(created);
        await db.SaveChangesAsync(ct);
        return created;
    }

    /// <summary>Read-only lookup that does not write a row - safe on hot read paths.</summary>
    public async Task<UserPreferences> PeekAsync(Guid userId, CancellationToken ct = default) =>
        await db.UserPreferences.AsNoTracking().FirstOrDefaultAsync(p => p.UserId == userId, ct)
        ?? new UserPreferences { UserId = userId };

    public static UserPreferencesDto ToDto(UserPreferences p) => new(
        p.TimeZoneId, p.ReviewVisibility, p.ShowProfilePublicly, p.AvailableForMessages,
        p.NotifyDesktopCalls, p.EmailOnNewMessage, p.EmailOnCourseDecision,
        p.EmailOnNewCourseReview, p.EmailOnLiveClassScheduled,
        p.PlaybackSpeed, p.AutoplayNextLesson, p.SoundOnNewMessage);
}
