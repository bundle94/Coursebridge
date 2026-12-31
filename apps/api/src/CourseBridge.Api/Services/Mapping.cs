using CourseBridge.Api.Contracts;
using CourseBridge.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using CourseBridge.Domain.Entities;
using CourseBridge.Domain.Enums;

namespace CourseBridge.Api.Services;

public static class Mapping
{
    public static UserProfileDto ToProfile(this User u, SubscriptionTier tier, IEnumerable<Permission> permissions) =>
        new(u.Id, u.Email, u.FirstName, u.LastName, u.FullName, u.PhoneNumber, u.AvatarUrl, u.Headline,
            u.Role, tier, permissions.Select(p => p.ToString()).OrderBy(p => p).ToArray(), u.CreatedAt);

    public static CreatorSummaryDto ToCreatorSummary(this User u) =>
        new(u.Id, u.FullName, u.AvatarUrl, u.Headline);

    /// <summary>
    /// As above, but honouring the creator's own privacy settings: a creator who has hidden
    /// their public profile keeps their name on their courses - that is unavoidable - but
    /// their headline is withheld, and students are told up front if messages are closed.
    /// </summary>
    public static CreatorSummaryDto ToCreatorSummary(this User u, UserPreferences? prefs) =>
        new(u.Id,
            u.FullName,
            u.AvatarUrl,
            prefs is null || prefs.ShowProfilePublicly ? u.Headline : null,
            prefs?.AvailableForMessages ?? true);

    public static LessonResourceDto ToDto(this LessonResource r, IFileStorage? storage = null) =>
        new(r.Id, r.Kind, r.Title, storage?.ResolveUrl(r.Url) ?? r.Url, r.SizeBytes);

    /// <summary>
    /// <paramref name="storage"/> is what turns a stored path into the address a browser
    /// gets. Passing it is how lesson media comes back signed and expiring on deployments
    /// that ask for that; leave it null and the stored value is used as-is.
    /// </summary>
    /// <summary>
    /// Prerequisites in the creator's order, with the link kept only where it still leads
    /// somewhere a reader can actually go.
    /// </summary>
    public static IReadOnlyList<PrerequisiteDto> ToDtos(this IEnumerable<CoursePrerequisite> items) =>
        items.OrderBy(p => p.Position)
            .Select(p => p.LinkedCourse is { IsPublished: true }
                ? new PrerequisiteDto(p.Text, p.LinkedCourseId, p.LinkedCourse.Slug)
                : new PrerequisiteDto(p.Text, null, null))
            .ToArray();

    public static LessonDto ToDto(
        this Lesson l, LessonProgress? progress, bool includeMedia, IFileStorage? storage = null)
    {
        // Media URLs are withheld from users who have not enrolled, unless the lesson is a preview.
        var video = includeMedia || l.IsPreview ? storage?.ResolveUrl(l.VideoUrl) ?? l.VideoUrl : null;
        var resources = includeMedia || l.IsPreview
            ? l.Resources.OrderBy(r => r.Kind).Select(r => r.ToDto(storage)).ToArray()
            : [];

        return new LessonDto(l.Id, l.SectionId, l.Title, l.Description, l.Position, video, l.DurationSeconds, l.IsPreview,
            resources,
            progress is null ? null : new LessonProgressDto(progress.SecondsWatched, progress.Completed, progress.UpdatedAt),
            l.TranscriptionStatus, l.TranscriptionError);
    }

    /// <summary>
    /// <paramref name="enrolledPreview"/> is passed in rather than read off the entity: the
    /// faces are only wanted on the screens that draw them, and loading every enrolment of
    /// every course to count five of them would be a poor trade.
    /// </summary>
    public static CourseListItemDto ToListItem(
        this Course c, IReadOnlyList<ParticipantDto>? enrolledPreview = null) =>
        new(c.Id, c.Title, c.Slug, c.Summary, c.ThumbnailUrl, c.Category, c.IsFree, c.Price, c.Currency,
            c.IsPublished, c.ReviewStatus, c.Lessons.Count, c.Enrollments.Count,
            c.Lessons.Sum(l => l.DurationSeconds),
            c.Reviews.Count == 0 ? null : Math.Round(c.Reviews.Average(r => r.Rating), 2),
            c.Reviews.Count,
            c.Creator.ToCreatorSummary(),
            c.CreatedAt,
            enrolledPreview ?? []);

    /// <summary>
    /// The first few enrolled students of each course, keyed by course.
    ///
    /// One correlated query with a Take inside it, rather than loading every enrolment and
    /// slicing in memory: a popular course could have thousands, and the card shows five.
    /// </summary>
    public static async Task<Dictionary<Guid, IReadOnlyList<ParticipantDto>>> EnrolledPreviewsAsync(
        CourseBridgeDbContext db, IReadOnlyCollection<Guid> courseIds, int perCourse = 5,
        CancellationToken ct = default)
    {
        if (courseIds.Count == 0) return [];

        var rows = await db.Courses
            .Where(c => courseIds.Contains(c.Id))
            .Select(c => new
            {
                CourseId = c.Id,
                People = c.Enrollments
                    .OrderByDescending(e => e.EnrolledAt)
                    .Take(perCourse)
                    .Select(e => new ParticipantDto(
                        e.StudentId,
                        e.Student.FirstName + " " + e.Student.LastName,
                        e.Student.AvatarUrl,
                        e.EnrolledAt))
                    .ToList(),
            })
            .ToListAsync(ct);

        return rows.ToDictionary(r => r.CourseId, r => (IReadOnlyList<ParticipantDto>)r.People);
    }

    /// <summary>
    /// The name to publish for a review's author. Applied server-side: hiding it in the
    /// client would still ship the real name in the payload.
    /// </summary>
    public static string DisplayNameFor(string fullName, ReviewVisibility visibility) => visibility switch
    {
        ReviewVisibility.Anonymous => "Anonymous",
        ReviewVisibility.Initials => Initials(fullName),
        _ => fullName,
    };

    private static string Initials(string fullName)
    {
        var parts = fullName.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length == 0) return "Anonymous";

        var letters = parts.Take(2).Select(p => char.ToUpperInvariant(p[0]));
        return string.Join(".", letters) + ".";
    }

    public static CourseReviewDto ToDto(this CourseReview r, Guid? viewerId) =>
        new(r.Id, r.CourseId, r.StudentId, r.Student?.FullName ?? "Unknown", r.Student?.AvatarUrl,
            r.Rating, r.Body, r.CreatedAt, r.UpdatedAt,
            viewerId is not null && r.StudentId == viewerId,
            r.ReplyBody is null
                ? null
                : new ReviewReplyDto(
                    r.ReplyBody,
                    r.ReplyAuthorId,
                    r.ReplyAuthor?.FullName ?? "Course creator",
                    r.ReplyAuthor?.AvatarUrl,
                    r.RepliedAt ?? r.CreatedAt,
                    r.ReplyUpdatedAt));

    /// <summary>As above, but honouring the author's chosen visibility.</summary>
    public static CourseReviewDto ToDto(this CourseReview r, Guid? viewerId, ReviewVisibility visibility)
    {
        var dto = r.ToDto(viewerId);
        var mine = viewerId is not null && r.StudentId == viewerId;

        // Your own review always shows your name to you, so you can see what you wrote.
        if (mine || visibility == ReviewVisibility.FullName) return dto;

        return dto with
        {
            StudentName = DisplayNameFor(dto.StudentName, visibility),
            StudentAvatarUrl = null,
        };
    }

    public static RatingSummaryDto ToSummary(this IReadOnlyCollection<CourseReview> reviews)
    {
        if (reviews.Count == 0) return RatingSummaryDto.Empty;

        var distribution = Enumerable.Range(1, 5)
            .ToDictionary(star => star, star => reviews.Count(r => r.Rating == star));

        return new RatingSummaryDto(
            Math.Round(reviews.Average(r => r.Rating), 2),
            reviews.Count,
            distribution);
    }

    /// <summary>
    /// Renders a thread from one participant's point of view: "counterpart" is whoever
    /// the viewer is not. A direct admin thread has no course, so it labels itself.
    /// </summary>
    /// <summary>What the last message looked like in one line, for the thread list.</summary>
    private static string? Preview(ChatMessage? m) => m switch
    {
        null => null,
        { DeletedAt: not null } => "Message deleted",
        { Kind: ChatMessageKind.VoiceNote } => "Voice note",
        { Kind: ChatMessageKind.Image } => "Photo",
        { Kind: ChatMessageKind.File } => m.MediaName ?? "File",
        _ => m.Body,
    };

    public static ChatThreadDto ToThreadDto(
        this ChatThread t, Guid viewerId, int memberCount = 0, bool counterpartBlocked = false,
        DateTimeOffset? lastReadAt = null)
    {
        var last = t.Messages?.OrderByDescending(m => m.SentAt).FirstOrDefault();

        // Counted against this viewer's own read position rather than the message's single
        // ReadAt column, which cannot mean anything useful once a thread has more than two
        // people in it. Never read at all means everything from others is unread.
        var unread = t.Messages?.Count(m =>
            m.SenderId != viewerId
            && m.DeletedAt == null
            && (lastReadAt == null || m.SentAt > lastReadAt)) ?? 0;

        if (t.Kind == ChatThreadKind.CourseGroup)
        {
            // A group has no counterpart, so the course stands in for one - the id is the
            // course's, which is what the client keys the avatar and title off.
            return new ChatThreadDto(
                t.Id, t.CourseId, t.Course?.Title ?? "Course",
                t.CourseId ?? Guid.Empty, t.Course?.Title ?? "Course", null, UserRole.Student,
                Preview(last), t.LastMessageAt, unread,
                ChatThreadKind.CourseGroup, memberCount);
        }

        var other = t.CounterpartUser(viewerId);

        return new ChatThreadDto(
            t.Id,
            t.CourseId,
            t.Course?.Title ?? "Direct message",
            other.Id,
            other.FullName,
            other.AvatarUrl,
            other.Role,
            Preview(last),
            t.LastMessageAt,
            unread,
            ChatThreadKind.Direct,
            0,
            counterpartBlocked);
    }

    public static ChatMessageDto ToDto(this ChatMessage m)
    {
        // A removed message keeps its place in the conversation but gives nothing up: no
        // body, no media, nothing a client could render from what used to be there.
        if (m.DeletedAt is not null)
        {
            return new(m.Id, m.ThreadId, m.SenderId, m.Sender?.FullName ?? "Unknown",
                m.Sender?.AvatarUrl, m.Kind, null, null, null, m.SentAt, m.ReadAt,
                Deleted: true);
        }

        return new(m.Id, m.ThreadId, m.SenderId, m.Sender?.FullName ?? "Unknown", m.Sender?.AvatarUrl,
            m.Kind, m.Body, m.MediaUrl, m.MediaDurationSeconds, m.SentAt, m.ReadAt,
            m.MediaName, m.MediaSizeBytes, false,
            m.ReplyToId,
            m.ReplyTo?.Sender?.FullName,
            m.ReplyTo is null ? null : Preview(m.ReplyTo));
    }

    public static ParticipantDto ToDto(this LiveClassParticipant p) =>
        new(p.UserId, p.User.FullName, p.User.AvatarUrl, p.JoinedAt);

    /// <summary>
    /// Reports the status the class actually has right now. Pass <paramref name="now"/> to
    /// have a class past its scheduled end reported as Ended even if nothing has written
    /// that to the database yet.
    /// </summary>
    public static LiveClassDto ToDto(this LiveClass c, DateTimeOffset? now = null)
    {
        var status = now is not null && c.IsOver(now.Value) ? LiveClassStatus.Ended : c.Status;
        var present = status == LiveClassStatus.Ended
            ? []
            : c.Participants.Where(p => p.IsPresent).Select(p => p.ToDto()).ToArray();

        return new LiveClassDto(c.Id, c.CourseId, c.Course?.Title ?? "", c.HostId,
            c.Host?.FullName ?? "", c.Host?.AvatarUrl, c.Title, c.Description,
            c.ScheduledFor, c.DurationMinutes, status, present);
    }

    public static EnrollmentStateDto ToState(this Enrollment e, int lessonTotal, Guid? nextLessonId)
    {
        var done = e.Progress.Count(p => p.Completed);
        var pct = lessonTotal == 0 ? 0 : (int)Math.Round(done * 100.0 / lessonTotal);
        return new EnrollmentStateDto(e.Id, e.EnrolledAt, e.CompletedAt, done, lessonTotal, pct, nextLessonId);
    }

    public static string Slugify(string title)
    {
        var lower = title.ToLowerInvariant().Trim();
        var chars = lower.Select(c => char.IsLetterOrDigit(c) ? c : '-').ToArray();
        var slug = new string(chars);
        while (slug.Contains("--")) slug = slug.Replace("--", "-");
        return slug.Trim('-');
    }
}
