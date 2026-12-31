using CourseBridge.Domain.Entities;
using CourseBridge.Domain.Enums;
using CourseBridge.Infrastructure.Persistence;

namespace CourseBridge.Api.Services;

/// <summary>
/// Writes the bell-menu entries.
///
/// Separate from <see cref="NotificationMailer"/> on purpose: that reaches someone who is
/// not here, this one tells them when they are. They fire from the same places and are
/// allowed to disagree - a creator wants an email for a decision on their course but not
/// for every single review, while the bell can carry both because it costs nothing to
/// scroll past.
/// </summary>
public class Notifier(CourseBridgeDbContext db)
{
    /// <summary>
    /// A student rated a course. Goes to the creator, carrying the student as the actor so
    /// the row can show their face - or whatever their review-visibility setting allows.
    /// </summary>
    public void CourseReviewed(Course course, User student, int rating, string displayName, bool showAvatar)
    {
        if (course.CreatorId == student.Id) return;

        db.Notifications.Add(new Notification
        {
            UserId = course.CreatorId,
            Kind = NotificationKind.CourseReviewed,
            Title = "New review",
            Body = $"You received a {rating}-star review for ‘{course.Title}’.",
            ActorId = student.Id,
            ActorName = displayName,
            ActorAvatarUrl = showAvatar ? student.AvatarUrl : null,
            CourseId = course.Id,
            CourseSlug = course.Slug,
        });
    }

    /// <summary>An administrator approved a course, so it is now in the catalogue.</summary>
    public void CoursePublished(Course course)
    {
        db.Notifications.Add(new Notification
        {
            UserId = course.CreatorId,
            Kind = NotificationKind.CoursePublished,
            Title = "Course published",
            Body = $"‘{course.Title}’ was approved and is now live in the catalogue.",
            CourseId = course.Id,
            CourseSlug = course.Slug,
        });
    }

    /// <summary>
    /// An administrator sent a course back. The reviewer's note is carried in the body,
    /// trimmed to fit: a line saying only "not approved" sends the creator hunting for the
    /// reason, which was the whole objection to putting rejections here at all.
    /// </summary>
    public void CourseReturned(Course course, CourseReviewStatus decision, string? note)
    {
        var refused = decision == CourseReviewStatus.Rejected;
        var opening = refused
            ? $"‘{course.Title}’ was not approved."
            : $"‘{course.Title}’ needs changes before it can be published.";

        var trimmed = string.IsNullOrWhiteSpace(note) ? null : Shorten(note.Trim(), 500 - opening.Length - 1);

        db.Notifications.Add(new Notification
        {
            UserId = course.CreatorId,
            Kind = NotificationKind.CourseReturned,
            Title = refused ? "Course not approved" : "Changes requested",
            Body = trimmed is null ? opening : $"{opening} {trimmed}",
            CourseId = course.Id,
            CourseSlug = course.Slug,
        });
    }

    /// <summary>Cuts at a word boundary where there is one, so the body never ends mid-word.</summary>
    private static string Shorten(string text, int limit)
    {
        if (limit <= 1) return string.Empty;
        if (text.Length <= limit) return text;

        var cut = text[..(limit - 1)];
        var space = cut.LastIndexOf(' ');
        return (space > limit / 2 ? cut[..space] : cut).TrimEnd(',', '.', ';', ' ') + "…";
    }
}
