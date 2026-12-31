using CourseBridge.Api.Auth;
using CourseBridge.Api.Contracts;
using CourseBridge.Api.Services;
using CourseBridge.Domain.Entities;
using CourseBridge.Domain.Enums;
using CourseBridge.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CourseBridge.Api.Controllers;

[ApiController]
[Route("api/courses/{courseId:guid}/reviews")]
public class ReviewsController(CourseBridgeDbContext db, NotificationMailer mailer, Notifier notifier) : ControllerBase
{
    public record ReviewListResponse(
        RatingSummaryDto Summary,
        IReadOnlyList<CourseReviewDto> Items,
        int Total,
        CourseReviewDto? MyReview);

    /// <summary>Reviews for a course. Public - anyone deciding whether to enrol can read them.</summary>
    [HttpGet]
    [AllowAnonymous]
    public async Task<ActionResult<ReviewListResponse>> List(
        Guid courseId,
        [FromQuery] int? stars,
        [FromQuery] string sort = "recent",
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10,
        CancellationToken ct = default)
    {
        if (!await db.Courses.AnyAsync(c => c.Id == courseId, ct))
            return NotFound(new ApiError("course_not_found", "That course does not exist."));

        pageSize = Math.Clamp(pageSize, 1, 50);
        page = Math.Max(page, 1);
        Guid? userId = User.Identity?.IsAuthenticated == true ? User.UserId() : null;

        // The summary always covers every review, not just the filtered page.
        var all = await db.Courses.Where(c => c.Id == courseId)
            .SelectMany(c => c.Reviews)
            .Select(r => new { r.Rating })
            .ToListAsync(ct);

        var summary = all.Count == 0
            ? RatingSummaryDto.Empty
            : new RatingSummaryDto(
                Math.Round(all.Average(r => r.Rating), 2),
                all.Count,
                Enumerable.Range(1, 5).ToDictionary(s => s, s => all.Count(r => r.Rating == s)));

        var query = db.CourseReviews.Include(r => r.Student).Include(r => r.ReplyAuthor)
            .Where(r => r.CourseId == courseId);
        if (stars is >= 1 and <= 5) query = query.Where(r => r.Rating == stars);

        query = sort switch
        {
            "highest" => query.OrderByDescending(r => r.Rating).ThenByDescending(r => r.CreatedAt),
            "lowest" => query.OrderBy(r => r.Rating).ThenByDescending(r => r.CreatedAt),
            _ => query.OrderByDescending(r => r.CreatedAt),
        };

        var total = await query.CountAsync(ct);
        var items = await query.Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);

        CourseReview? mine = null;
        if (userId is not null)
        {
            mine = await db.CourseReviews.Include(r => r.Student).Include(r => r.ReplyAuthor)
                .FirstOrDefaultAsync(r => r.CourseId == courseId && r.StudentId == userId, ct);
        }

        // One lookup for the page's authors rather than one per review.
        var authorIds = items.Select(r => r.StudentId).Distinct().ToList();
        var visibility = await db.UserPreferences
            .Where(p => authorIds.Contains(p.UserId))
            .ToDictionaryAsync(p => p.UserId, p => p.ReviewVisibility, ct);

        return Ok(new ReviewListResponse(
            summary,
            items.Select(r => r.ToDto(userId,
                visibility.GetValueOrDefault(r.StudentId, ReviewVisibility.FullName))).ToArray(),
            total,
            mine?.ToDto(userId)));
    }

    /// <summary>
    /// Creates or replaces the caller's review. Only someone enrolled in the course may
    /// review it, and a creator cannot review their own course.
    /// </summary>
    [HttpPut]
    [RequiresPermission(Permission.ReviewEnrolledCourse)]
    public async Task<ActionResult<CourseReviewDto>> Upsert(
        Guid courseId, UpsertReviewRequest request, CancellationToken ct)
    {
        var userId = User.UserId();
        var course = await db.Courses.FirstOrDefaultAsync(c => c.Id == courseId, ct);

        if (course is null)
            return NotFound(new ApiError("course_not_found", "That course does not exist."));

        if (course.CreatorId == userId)
            return BadRequest(new ApiError("own_course", "You cannot review your own course."));

        var enrolled = await db.Enrollments.AnyAsync(e => e.CourseId == courseId && e.StudentId == userId, ct);
        if (!enrolled)
            return StatusCode(StatusCodes.Status403Forbidden,
                new ApiError("not_enrolled", "Only students enrolled in this course can review it."));

        var body = string.IsNullOrWhiteSpace(request.Body) ? null : request.Body.Trim();

        var review = await db.CourseReviews
            .FirstOrDefaultAsync(r => r.CourseId == courseId && r.StudentId == userId, ct);

        var isNew = review is null;

        if (review is null)
        {
            review = new CourseReview
            {
                CourseId = courseId,
                StudentId = userId,
                Rating = request.Rating,
                Body = body
            };
            db.CourseReviews.Add(review);
        }
        else
        {
            review.Rating = request.Rating;
            review.Body = body;
            review.UpdatedAt = DateTimeOffset.UtcNow;
        }

        await db.SaveChangesAsync(ct);
        await db.Entry(review).Reference(r => r.Student).LoadAsync(ct);
        await db.Entry(review).Reference(r => r.ReplyAuthor).LoadAsync(ct);

        // Only the first rating is news; silently emailing on every edit would be noise.
        if (isNew)
        {
            await mailer.NewCourseReviewAsync(course.CreatorId, course.Title, review.Rating, body, ct);

            // The bell row carries the student's face, unless they review under initials
            // or anonymously - the same rule the review itself is published under, so the
            // creator cannot learn from the notification what the page will not tell them.
            var visibility = await db.UserPreferences
                .Where(p => p.UserId == userId)
                .Select(p => p.ReviewVisibility)
                .FirstOrDefaultAsync(ct);
            if (visibility == default) visibility = ReviewVisibility.FullName;

            if (review.Student is not null)
            {
                notifier.CourseReviewed(
                    course, review.Student, review.Rating,
                    Mapping.DisplayNameFor(review.Student.FullName, visibility),
                    showAvatar: visibility == ReviewVisibility.FullName);
                await db.SaveChangesAsync(ct);
            }
        }

        // The author sees their own name; everyone else sees whatever they chose.
        return Ok(review.ToDto(userId));
    }

    /// <summary>Removes the caller's own review. Admins may remove any.</summary>
    [HttpDelete]
    [Authorize]
    public async Task<IActionResult> Delete(Guid courseId, [FromQuery] Guid? studentId, CancellationToken ct)
    {
        var userId = User.UserId();
        var isAdmin = User.Role() == UserRole.Admin;
        var target = isAdmin && studentId is not null ? studentId.Value : userId;

        if (target != userId && !isAdmin) return Forbid();

        var removed = await db.CourseReviews
            .Where(r => r.CourseId == courseId && r.StudentId == target)
            .ExecuteDeleteAsync(ct);

        return removed == 0
            ? NotFound(new ApiError("review_not_found", "There is no review to remove."))
            : NoContent();
    }

    // ------------------------------------------------------------------
    // Creator replies
    // ------------------------------------------------------------------

    /// <summary>
    /// Writes or replaces the public response to a review. Only the course's own creator
    /// (or an admin) may respond, and only on their own course.
    /// </summary>
    [HttpPut("{reviewId:guid}/reply")]
    [RequiresPermission(Permission.RespondToReviews)]
    public async Task<ActionResult<CourseReviewDto>> UpsertReply(
        Guid courseId, Guid reviewId, UpsertReplyRequest request, CancellationToken ct)
    {
        var (review, failure) = await LoadForReplyAsync(courseId, reviewId, ct);
        if (failure is not null) return failure;

        var body = request.Body.Trim();
        if (body.Length == 0)
            return BadRequest(new ApiError("empty_reply", "The reply is empty."));

        var isFirstReply = review!.ReplyBody is null;
        review.ReplyBody = body;
        review.ReplyAuthorId = User.UserId();
        if (isFirstReply) review.RepliedAt = DateTimeOffset.UtcNow;
        else review.ReplyUpdatedAt = DateTimeOffset.UtcNow;

        await db.SaveChangesAsync(ct);
        await db.Entry(review).Reference(r => r.Student).LoadAsync(ct);
        await db.Entry(review).Reference(r => r.ReplyAuthor).LoadAsync(ct);

        return Ok(review.ToDto(User.UserId()));
    }

    [HttpDelete("{reviewId:guid}/reply")]
    [RequiresPermission(Permission.RespondToReviews)]
    public async Task<IActionResult> DeleteReply(Guid courseId, Guid reviewId, CancellationToken ct)
    {
        var (review, failure) = await LoadForReplyAsync(courseId, reviewId, ct);
        if (failure is not null) return failure;

        if (review!.ReplyBody is null)
            return NotFound(new ApiError("reply_not_found", "There is no reply to remove."));

        review.ReplyBody = null;
        review.ReplyAuthorId = null;
        review.RepliedAt = null;
        review.ReplyUpdatedAt = null;

        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>Loads the review and checks the caller owns the course it belongs to.</summary>
    private async Task<(CourseReview? Review, ActionResult? Failure)> LoadForReplyAsync(
        Guid courseId, Guid reviewId, CancellationToken ct)
    {
        var course = await db.Courses.FirstOrDefaultAsync(c => c.Id == courseId, ct);
        if (course is null)
            return (null, NotFound(new ApiError("course_not_found", "That course does not exist.")));

        if (course.CreatorId != User.UserId() && User.Role() != UserRole.Admin)
            return (null, StatusCode(StatusCodes.Status403Forbidden,
                new ApiError("not_course_creator", "Only the creator of this course can reply to its reviews.")));

        var review = await db.CourseReviews
            .FirstOrDefaultAsync(r => r.Id == reviewId && r.CourseId == courseId, ct);

        if (review is null)
            return (null, NotFound(new ApiError("review_not_found", "That review does not exist.")));

        return (review, null);
    }
}
