using CourseBridge.Domain.Enums;

namespace CourseBridge.Domain.Entities;

/// <summary>
/// Something that happened to you, waiting in the bell menu.
///
/// The text is composed when the event happens and stored, rather than being rebuilt
/// from the course and review rows at read time. A notification is a record of a moment:
/// if the course is later renamed, or the review edited or deleted, the line that
/// announced it should still say what it said - and it should not need the row it came
/// from to still exist.
/// </summary>
public class Notification
{
    public Guid Id { get; set; } = Guid.NewGuid();

    /// <summary>Who it is for.</summary>
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;

    public NotificationKind Kind { get; set; }
    public string Title { get; set; } = null!;
    public string Body { get; set; } = null!;

    /// <summary>
    /// The person who caused it, where there is one - a student leaving a review. Their
    /// name and avatar are copied rather than joined for the same reason as the text: a
    /// later change to their profile must not rewrite an old line, and the row survives
    /// them deleting their account.
    /// </summary>
    public Guid? ActorId { get; set; }
    public string? ActorName { get; set; }
    public string? ActorAvatarUrl { get; set; }

    /// <summary>Where clicking it goes, when that is a course.</summary>
    public Guid? CourseId { get; set; }
    public string? CourseSlug { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? ReadAt { get; set; }
}
