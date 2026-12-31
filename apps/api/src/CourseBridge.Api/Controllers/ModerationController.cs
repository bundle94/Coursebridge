using CourseBridge.Api.Auth;
using CourseBridge.Api.Contracts;
using CourseBridge.Api.Services;
using CourseBridge.Domain.Entities;
using CourseBridge.Domain.Enums;
using CourseBridge.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CourseBridge.Api.Controllers;

/// <summary>
/// Publishing review. A creator submits a course; an administrator reads it lesson by
/// lesson and either approves it, sends it back with feedback, or refuses it.
///
/// Nothing a creator writes reaches students without passing through here.
/// </summary>
[ApiController]
[Route("api/admin/moderation")]
public class ModerationController(
    CourseBridgeDbContext db,
    NotificationMailer mailer,
    Notifier notifier,
    IFileStorage storage,
    ILogger<ModerationController> logger) : ControllerBase
{
    /// <summary>Courses waiting for a decision, longest-waiting first.</summary>
    [HttpGet("queue")]
    [RequiresPermission(Permission.ModerateCourses)]
    public async Task<ActionResult<IEnumerable<ModerationQueueItemDto>>> Queue(
        [FromQuery] CourseReviewStatus? status, CancellationToken ct = default)
    {
        var wanted = status ?? CourseReviewStatus.PendingReview;

        var courses = await db.Courses
            .Include(c => c.Creator).Include(c => c.Lessons).Include(c => c.ReviewNotes)
            .AsSplitQuery()
            .Where(c => c.ReviewStatus == wanted)
            .OrderBy(c => c.SubmittedForReviewAt ?? c.UpdatedAt)
            .ToListAsync(ct);

        return Ok(courses.Select(c => new ModerationQueueItemDto(
            c.Id, c.Title, c.Slug, c.Category, c.Creator.ToCreatorSummary(),
            c.Lessons.Count, c.Lessons.Sum(l => l.DurationSeconds), c.IsFree, c.Price,
            c.ReviewStatus, c.SubmittedForReviewAt, c.TimesReturned,
            c.ReviewedAt is not null)).ToArray());
    }

    /// <summary>How many are waiting, for the navigation badge.</summary>
    [HttpGet("queue/count")]
    [RequiresPermission(Permission.ModerateCourses)]
    public async Task<ActionResult<int>> QueueCount(CancellationToken ct) =>
        Ok(await db.Courses.CountAsync(c => c.ReviewStatus == CourseReviewStatus.PendingReview, ct));

    /// <summary>
    /// Everything a reviewer needs: the course, every lesson with its media and
    /// attachments, and the feedback history.
    /// </summary>
    [HttpGet("{courseId:guid}")]
    [RequiresPermission(Permission.ModerateCourses)]
    public async Task<ActionResult<ModerationDetailDto>> Detail(Guid courseId, CancellationToken ct)
    {
        var course = await db.Courses
            .Include(c => c.Creator)
            .Include(c => c.Prerequisites).ThenInclude(p => p.LinkedCourse)
            .Include(c => c.Lessons).ThenInclude(l => l.Resources)
            .Include(c => c.ReviewNotes).ThenInclude(n => n.Lesson)
            .Include(c => c.ReviewedBy)
            .AsSplitQuery()
            .FirstOrDefaultAsync(c => c.Id == courseId, ct);

        if (course is null) return NotFound(new ApiError("course_not_found", "That course does not exist."));

        // A reviewer sees every lesson in full, published or not - that is the job.
        var lessons = course.Lessons.OrderBy(l => l.Position)
            .Select(l => l.ToDto(null, includeMedia: true, storage))
            .ToArray();

        var notes = course.ReviewNotes
            .OrderByDescending(n => n.CreatedAt)
            .Select(n => new ReviewNoteDto(n.Id, n.LessonId, n.Lesson?.Title, n.Body,
                n.Decision, n.AuthorName, n.CreatedAt))
            .ToArray();

        return Ok(new ModerationDetailDto(
            course.Id, course.Title, course.Slug, course.Description, course.Summary, course.Category,
            course.Prerequisites.ToDtos(), course.IsFree, course.Price, course.Currency,
            course.Creator.ToCreatorSummary(), course.ReviewStatus,
            course.SubmittedForReviewAt, course.ReviewedAt, course.ReviewedBy?.FullName,
            lessons, notes));
    }

    /// <summary>
    /// Records a decision and its feedback. Approving publishes the course; anything else
    /// leaves it unpublished and hands it back to the creator with notes.
    /// </summary>
    [HttpPost("{courseId:guid}/decision")]
    [RequiresPermission(Permission.ModerateCourses)]
    public async Task<IActionResult> Decide(
        Guid courseId, ReviewDecisionRequest request, CancellationToken ct)
    {
        if (request.Decision is not (CourseReviewStatus.Approved
            or CourseReviewStatus.ChangesRequested or CourseReviewStatus.Rejected))
        {
            return BadRequest(new ApiError("invalid_decision",
                "A decision must be Approved, ChangesRequested or Rejected."));
        }

        var note = request.Note?.Trim();
        var lessonNotes = request.LessonNotes
            .Where(n => !string.IsNullOrWhiteSpace(n.Body))
            .ToList();

        // Turning a course down without saying why is not a review.
        if (request.Decision != CourseReviewStatus.Approved
            && string.IsNullOrWhiteSpace(note) && lessonNotes.Count == 0)
        {
            return BadRequest(new ApiError("feedback_required",
                "Explain what needs to change, either overall or against a lesson."));
        }

        var course = await db.Courses.Include(c => c.Lessons)
            .FirstOrDefaultAsync(c => c.Id == courseId, ct);

        if (course is null) return NotFound(new ApiError("course_not_found", "That course does not exist."));

        var reviewerId = User.UserId();
        var reviewerName = await db.Users.Where(u => u.Id == reviewerId)
            .Select(u => u.FirstName + " " + u.LastName).FirstOrDefaultAsync(ct) ?? "Reviewer";

        // Any lesson note must belong to this course.
        var lessonIds = course.Lessons.Select(l => l.Id).ToHashSet();
        if (lessonNotes.Any(n => !lessonIds.Contains(n.LessonId)))
            return BadRequest(new ApiError("unknown_lesson", "A note referenced a lesson from another course."));

        if (!string.IsNullOrWhiteSpace(note))
        {
            db.CourseReviewNotes.Add(new CourseReviewNote
            {
                CourseId = course.Id,
                Body = note,
                Decision = request.Decision,
                AuthorId = reviewerId,
                AuthorName = reviewerName
            });
        }

        foreach (var lessonNote in lessonNotes)
        {
            db.CourseReviewNotes.Add(new CourseReviewNote
            {
                CourseId = course.Id,
                LessonId = lessonNote.LessonId,
                Body = lessonNote.Body.Trim(),
                Decision = request.Decision,
                AuthorId = reviewerId,
                AuthorName = reviewerName
            });
        }

        if (request.Decision is CourseReviewStatus.ChangesRequested or CourseReviewStatus.Rejected)
            course.TimesReturned++;

        course.ReviewStatus = request.Decision;
        course.ReviewedAt = DateTimeOffset.UtcNow;
        course.ReviewedById = reviewerId;
        course.IsPublished = request.Decision == CourseReviewStatus.Approved;
        course.UpdatedAt = DateTimeOffset.UtcNow;

        if (request.Decision == CourseReviewStatus.Approved) notifier.CoursePublished(course);
        else notifier.CourseReturned(course, request.Decision, note);

        await db.SaveChangesAsync(ct);

        logger.LogInformation("Course {CourseId} {Decision} by {Reviewer}",
            course.Id, request.Decision, reviewerName);

        // The creator is not watching the queue, so tell them the outcome.
        await mailer.CourseDecisionAsync(
            course.CreatorId, course.Title, DecisionWording(request.Decision), note, ct);

        return NoContent();
    }

    /// <summary>Plain-English decision for the creator's email.</summary>
    private static string DecisionWording(CourseReviewStatus decision) => decision switch
    {
        CourseReviewStatus.Approved => "approved and published",
        CourseReviewStatus.ChangesRequested => "returned for changes",
        _ => "not approved",
    };

    /// <summary>
    /// Takes a published course back off the catalogue, with a reason. Existing students
    /// keep their access; it simply stops being findable or enrollable.
    /// </summary>
    [HttpPost("{courseId:guid}/unpublish")]
    [RequiresPermission(Permission.ModerateCourses)]
    public async Task<IActionResult> Unpublish(
        Guid courseId, [FromBody] ReviewDecisionRequest request, CancellationToken ct)
    {
        var course = await db.Courses.FirstOrDefaultAsync(c => c.Id == courseId, ct);
        if (course is null) return NotFound(new ApiError("course_not_found", "That course does not exist."));

        if (string.IsNullOrWhiteSpace(request.Note))
            return BadRequest(new ApiError("feedback_required", "Give the creator a reason."));

        var reviewerId = User.UserId();
        var reviewerName = await db.Users.Where(u => u.Id == reviewerId)
            .Select(u => u.FirstName + " " + u.LastName).FirstOrDefaultAsync(ct) ?? "Reviewer";

        db.CourseReviewNotes.Add(new CourseReviewNote
        {
            CourseId = course.Id,
            Body = request.Note.Trim(),
            Decision = CourseReviewStatus.ChangesRequested,
            AuthorId = reviewerId,
            AuthorName = reviewerName
        });

        course.IsPublished = false;
        course.ReviewStatus = CourseReviewStatus.ChangesRequested;
        course.TimesReturned++;
        course.ReviewedAt = DateTimeOffset.UtcNow;
        course.ReviewedById = reviewerId;

        await db.SaveChangesAsync(ct);
        return NoContent();
    }
}
