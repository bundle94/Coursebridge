using CourseBridge.Domain.Entities;
using CourseBridge.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace CourseBridge.Api.Configuration;

public enum SettingKind { Integer, Decimal, Percent, Bytes, Minutes, Toggle }

/// <summary>
/// The catalogue of tunable settings: key, default, bounds and a human description.
///
/// Declaring them here rather than scattering magic numbers through the controllers means
/// the admin screen can render itself from this list, and every value has a stated range
/// so a typo cannot set the OTP lifetime to a year.
/// </summary>
public record SettingDefinition(
    string Key,
    string Group,
    string Label,
    string Description,
    SettingKind Kind,
    decimal Default,
    decimal Min,
    decimal Max,
    string? Unit = null,
    /// <summary>
    /// Key of a Toggle this setting hangs off. While that toggle is off this one does
    /// nothing, and the admin screen leaves it out rather than offering a knob that is
    /// not connected to anything.
    /// </summary>
    string? DependsOn = null);

public static class SettingKeys
{
    // Registration
    public const string OtpLifetimeMinutes = "auth.otp.lifetime_minutes";
    public const string OtpMaxAttempts = "auth.otp.max_attempts";
    public const string OtpMaxResends = "auth.otp.max_resends";

    // Uploads
    public const string MaxVideoMb = "uploads.max_video_mb";
    public const string MaxDocumentMb = "uploads.max_document_mb";
    public const string MaxImageMb = "uploads.max_image_mb";
    public const string MaxVoiceNoteMb = "uploads.max_voice_note_mb";

    // Learning
    public const string LessonCompletionPercent = "learning.lesson_completion_percent";

    public const string TranscriptionEnabled = "transcription.enabled";
    public const string TranscriptionMaxMinutes = "transcription.max_minutes_per_video";

    // Live classes
    public const string CallRingTimeoutSeconds = "calls.ring_timeout_seconds";

    public const string LiveClassIdleGraceMinutes = "live.idle_grace_minutes";
    public const string LiveClassHardStopMinutes = "live.hard_stop_minutes";

    // Money
    public const string PlatformCommissionPercent = "billing.commission_percent";
    public const string PlatformCommissionCap = "billing.commission_cap";
    public const string PlatformOrderFee = "billing.order_fee";

    // Moderation
    public const string RequireReviewOnEdit = "moderation.require_review_on_edit";

    // Profile
    public const string RequireExtraProfileDetails = "profile.require_extra_details";
    public const string ExtraProfileDetailsDismissible = "profile.extra_details_dismissible";
    public const string ExtraProfileDetailsReaskHours = "profile.extra_details_reask_hours";

    // Course promos shown between lessons
    public const string PromosEnabled = "promos.enabled";
    public const string PromoSkipSeconds = "promos.skip_after_seconds";
    public const string PromoEveryNLessons = "promos.every_n_lessons";

    // Free-tier limits (0 means unlimited)
    public const string FreeStudentEnrolmentLimit = "limits.free_student_enrolments";
    public const string FreeCreatorPublishedLimit = "limits.free_creator_published_courses";
}

public static class SettingCatalogue
{
    public static readonly SettingDefinition[] All =
    [
        new(SettingKeys.OtpLifetimeMinutes, "Registration", "Verification code lifetime",
            "How long a sign-up code stays valid.", SettingKind.Minutes, 10, 2, 60, "min"),
        new(SettingKeys.OtpMaxAttempts, "Registration", "Code attempts allowed",
            "Wrong codes before the sign-up session is locked.", SettingKind.Integer, 5, 1, 20),
        new(SettingKeys.OtpMaxResends, "Registration", "Code resends allowed",
            "New codes a person can request per sign-up.", SettingKind.Integer, 3, 1, 10),

        new(SettingKeys.MaxVideoMb, "Uploads", "Maximum video size",
            "Largest lesson video a creator can upload.", SettingKind.Bytes, 2048, 10, 10240, "MB"),
        new(SettingKeys.MaxDocumentMb, "Uploads", "Maximum PDF size",
            "Largest worksheet or document.", SettingKind.Bytes, 50, 1, 500, "MB"),
        new(SettingKeys.MaxImageMb, "Uploads", "Maximum image size",
            "Largest cover image or avatar.", SettingKind.Bytes, 8, 1, 50, "MB"),
        new(SettingKeys.MaxVoiceNoteMb, "Uploads", "Maximum voice note size",
            "Largest chat voice note.", SettingKind.Bytes, 25, 1, 100, "MB"),

        new(SettingKeys.LessonCompletionPercent, "Learning", "Lesson completion threshold",
            "How much of a lesson counts as finished.", SettingKind.Percent, 95, 50, 100, "%"),

        // Off by default. Transcription is a metered third-party call made on a creator's
        // upload, so it should be switched on deliberately rather than inherited.
        new(SettingKeys.TranscriptionEnabled, "Captions", "Generate captions automatically",
            "Send uploaded lesson videos for speech recognition and attach the result as "
            + "captions. A track a creator uploaded by hand is never replaced. Turn this off "
            + "to rely on manual .vtt uploads only.",
            SettingKind.Toggle, 0, 0, 1),
        new(SettingKeys.TranscriptionMaxMinutes, "Captions", "Longest video to transcribe",
            "Videos above this are left for a manual track. A ceiling on what one upload "
            + "can spend.",
            SettingKind.Minutes, 90, 1, 600, "min", SettingKeys.TranscriptionEnabled),

        new(SettingKeys.CallRingTimeoutSeconds, "Calls", "Ring for",
            "How long an unanswered call keeps ringing before it gives up. Both ends stop "
            + "at the same moment, so nobody is left with a phone ringing at an empty desk.",
            SettingKind.Integer, 45, 10, 180, "sec"),

        new(SettingKeys.LiveClassIdleGraceMinutes, "Online classes", "Idle grace period",
            "How long an empty class may run past its end before it closes.",
            SettingKind.Minutes, 10, 0, 120, "min"),
        new(SettingKeys.LiveClassHardStopMinutes, "Online classes", "Hard stop",
            "A class is closed this long past its end even with people still in it.",
            SettingKind.Minutes, 120, 15, 480, "min"),

        new(SettingKeys.RequireExtraProfileDetails, "Profile", "Ask for extra details",
            "When on, any student or creator who has not answered the extra-details form is "
            + "asked for them on their next visit. Country, interests and goal are required; "
            + "everything else can be skipped. Administrators are never asked - the answers "
            + "feed course recommendations, which an administrator account does not use. "
            + "Turning it off never discards answers already given.",
            SettingKind.Toggle, 0, 0, 1),
        new(SettingKeys.ExtraProfileDetailsDismissible, "Profile", "Let people close the prompt",
            "When on, the extra-details prompt has a close button and can be put off. When "
            + "off it must be answered before the person can carry on. Has no effect unless "
            + "\"Ask for extra details\" is on.",
            SettingKind.Toggle, 0, 0, 1),
        new(SettingKeys.ExtraProfileDetailsReaskHours, "Profile", "Ask again after",
            "How long to leave someone alone after they close the prompt, counted from when "
            + "they closed it.",
            SettingKind.Integer, 24, 1, 8760, "hours",
            DependsOn: SettingKeys.ExtraProfileDetailsDismissible),

        new(SettingKeys.RequireReviewOnEdit, "Moderation", "Re-review edited courses",
            "When on, changing a published course's lessons or description takes it off the "
            + "catalogue and sends it back for review. Students already enrolled keep their access.",
            SettingKind.Toggle, 0, 0, 1),

        new(SettingKeys.PromosEnabled, "Course promos", "Show course promos",
            "When on, students on the Free plan are shown another course on the platform "
            + "before a lesson and between lessons. Paying students never see them, and "
            + "a course is never promoted to someone already enrolled in it.",
            SettingKind.Toggle, 0, 0, 1),
        new(SettingKeys.PromoSkipSeconds, "Course promos", "Skippable after",
            "How long before the skip button appears. Zero lets it be skipped immediately.",
            SettingKind.Integer, 5, 0, 30, "sec",
            DependsOn: SettingKeys.PromosEnabled),
        new(SettingKeys.PromoEveryNLessons, "Course promos", "Show every",
            "1 promotes on every lesson, 3 on every third. Counted by the lesson's position "
            + "in the course, so the same lessons carry the promo each time through.",
            SettingKind.Integer, 3, 1, 20, "lessons",
            DependsOn: SettingKeys.PromosEnabled),

        new(SettingKeys.PlatformCommissionPercent, "Money", "Platform commission",
            "Share of each paid enrolment the platform keeps; the rest is credited to the creator.",
            SettingKind.Percent, 15, 0, 90, "%"),

        new(SettingKeys.PlatformCommissionCap, "Money", "Commission cap",
            "Most the percentage may come to on a single enrolment, before the flat fee. "
            + "The platform's cost per sale does not grow with the price, so without this an "
            + "expensive course pays far more than it costs to carry. 0 means no ceiling.",
            SettingKind.Decimal, 0, 0, 100000, "EUR"),

        new(SettingKeys.PlatformOrderFee, "Money", "Flat fee per enrolment",
            "Charged on top of the percentage for every paid enrolment, covering the fixed "
            + "cost of a sale. Never charged on a free or fully discounted enrolment. Note it "
            + "is regressive: it is a far larger share of a cheap course than a dear one. "
            + "0 means none.",
            SettingKind.Decimal, 0, 0, 1000, "EUR"),

        new(SettingKeys.FreeStudentEnrolmentLimit, "Free plan limits", "Enrolments on Free",
            "Courses a Free student may be enrolled in at once. 0 means unlimited.",
            SettingKind.Integer, 3, 0, 1000),
        new(SettingKeys.FreeCreatorPublishedLimit, "Free plan limits", "Published courses on Free",
            "Courses a Free creator may have published at once. 0 means unlimited.",
            SettingKind.Integer, 1, 0, 1000),
    ];

    public static SettingDefinition? Find(string key) => All.FirstOrDefault(d => d.Key == key);
}

/// <summary>
/// Reads and writes the tunable settings. Values are cached because several are consulted
/// on hot paths - every upload, every progress ping - and a database round trip per check
/// would be wasteful. Any write invalidates the cache.
/// </summary>
public class PlatformSettings(CourseBridgeDbContext db, IMemoryCache cache)
{
    private const string CacheKey = "platform:settings";
    private static readonly TimeSpan CacheFor = TimeSpan.FromMinutes(5);

    public async Task<IReadOnlyDictionary<string, decimal>> AllAsync(CancellationToken ct = default)
    {
        if (cache.TryGetValue(CacheKey, out IReadOnlyDictionary<string, decimal>? cached) && cached is not null)
            return cached;

        var stored = await db.PlatformSettings.AsNoTracking().ToListAsync(ct);

        // Defaults fill any gap, so a setting added in code works before anyone saves it.
        var values = SettingCatalogue.All.ToDictionary(d => d.Key, d => d.Default);
        foreach (var row in stored)
        {
            if (decimal.TryParse(row.Value, out var parsed) && values.ContainsKey(row.Key))
                values[row.Key] = parsed;
        }

        cache.Set(CacheKey, (IReadOnlyDictionary<string, decimal>)values, CacheFor);
        return values;
    }

    public async Task<decimal> GetAsync(string key, CancellationToken ct = default)
    {
        var all = await AllAsync(ct);
        return all.TryGetValue(key, out var value)
            ? value
            : SettingCatalogue.Find(key)?.Default ?? 0m;
    }

    public async Task<int> GetIntAsync(string key, CancellationToken ct = default) =>
        (int)await GetAsync(key, ct);

    public async Task<bool> GetBoolAsync(string key, CancellationToken ct = default) =>
        await GetAsync(key, ct) != 0;

    public void Invalidate() => cache.Remove(CacheKey);

    /// <summary>Returns the clamped value actually stored, or null if the key is unknown.</summary>
    public async Task<decimal?> SetAsync(string key, decimal value, Guid updatedBy, CancellationToken ct = default)
    {
        var definition = SettingCatalogue.Find(key);
        if (definition is null) return null;

        var clamped = Math.Clamp(value, definition.Min, definition.Max);

        var row = await db.PlatformSettings.FirstOrDefaultAsync(s => s.Key == key, ct);
        if (row is null)
        {
            row = new PlatformSetting { Key = key };
            db.PlatformSettings.Add(row);
        }

        row.Value = clamped.ToString(System.Globalization.CultureInfo.InvariantCulture);
        row.UpdatedAt = DateTimeOffset.UtcNow;
        row.UpdatedById = updatedBy;

        await db.SaveChangesAsync(ct);
        Invalidate();
        return clamped;
    }
}
