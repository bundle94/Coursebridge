using CourseBridge.Api.Auth;
using CourseBridge.Api.Configuration;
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
[Route("api/courses")]
public class CoursesController(
    CourseBridgeDbContext db,
    PlatformSettings settings,
    IFileStorage storage) : ControllerBase
{
    /// <summary>Public catalogue of published courses.</summary>
    [HttpGet]
    [AllowAnonymous]
    public async Task<ActionResult<PagedResult<CourseListItemDto>>> Browse(
        [FromQuery] string? q, [FromQuery] string? category, [FromQuery] bool? free,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 12, CancellationToken ct = default)
    {
        pageSize = Math.Clamp(pageSize, 1, 48);
        page = Math.Max(page, 1);

        var query = db.Courses
            .Include(c => c.Creator).Include(c => c.Lessons)
            .Include(c => c.Enrollments).Include(c => c.Reviews)
            .Where(c => c.IsPublished);

        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = $"%{q.Trim()}%";
            query = query.Where(c => EF.Functions.ILike(c.Title, term)
                                  || EF.Functions.ILike(c.Description, term)
                                  || EF.Functions.ILike(c.Category, term));
        }

        if (!string.IsNullOrWhiteSpace(category) && category != "All")
            query = query.Where(c => c.Category == category);

        if (free is true) query = query.Where(c => c.IsFree);
        if (free is false) query = query.Where(c => !c.IsFree);

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(c => c.Enrollments.Count).ThenByDescending(c => c.CreatedAt)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .ToListAsync(ct);

        // Faces for the cards, fetched once for the whole page rather than per card.
        var previews = await Mapping.EnrolledPreviewsAsync(db, items.Select(c => c.Id).ToList(), ct: ct);

        return Ok(new PagedResult<CourseListItemDto>(
            items.Select(c => c.ToListItem(previews.GetValueOrDefault(c.Id))).ToArray(),
            total, page, pageSize));
    }

    /// <summary>
    /// Categories that actually have published courses in them - the catalogue's filter
    /// chips, which should not offer a chip that returns nothing.
    /// </summary>
    [HttpGet("categories")]
    [AllowAnonymous]
    public async Task<ActionResult<IEnumerable<string>>> Categories(CancellationToken ct) =>
        Ok(await db.Courses.Where(c => c.IsPublished).Select(c => c.Category).Distinct().OrderBy(c => c).ToListAsync(ct));

    /// <summary>
    /// Every category a creator may file a course under, in admin-defined order. Distinct
    /// from the catalogue chips above: this includes categories nothing is published in yet.
    /// </summary>
    [HttpGet("categories/available")]
    [Authorize]
    public async Task<ActionResult<IEnumerable<string>>> AvailableCategories(CancellationToken ct) =>
        Ok(await db.CourseCategories
            .Where(c => c.IsActive)
            .OrderBy(c => c.Position).ThenBy(c => c.Name)
            .Select(c => c.Name)
            .ToListAsync(ct));

    /// <summary>Courses authored by the signed-in creator, published or not.</summary>
    [HttpGet("mine")]
    [RequiresPermission(Permission.ManageOwnCourses)]
    public async Task<ActionResult<IEnumerable<CourseListItemDto>>> Mine(CancellationToken ct)
    {
        var userId = User.UserId();
        var courses = await db.Courses
            .Include(c => c.Creator).Include(c => c.Lessons)
            .Include(c => c.Enrollments).Include(c => c.Reviews)
            .Where(c => c.CreatorId == userId)
            .OrderByDescending(c => c.UpdatedAt)
            .ToListAsync(ct);

        return Ok(courses.Select(c => c.ToListItem()).ToArray());
    }

    [HttpGet("{idOrSlug}")]
    [AllowAnonymous]
    public async Task<ActionResult<CourseDetailDto>> Get(string idOrSlug, CancellationToken ct)
    {
        var course = await FindAsync(idOrSlug, ct);
        if (course is null) return NotFound(new ApiError("course_not_found", "That course does not exist."));

        Guid? userId = User.Identity?.IsAuthenticated == true ? User.UserId() : null;
        var isOwner = userId is not null && (course.CreatorId == userId || User.Role() == UserRole.Admin);

        Enrollment? enrollment = null;
        if (userId is not null)
        {
            enrollment = await db.Enrollments
                .Include(e => e.Progress)
                .FirstOrDefaultAsync(e => e.CourseId == course.Id && e.StudentId == userId, ct);
        }

        // Unpublishing hides a course from the catalogue and stops new enrolments, but the
        // people already enrolled keep what they signed up for.
        if (!course.IsPublished && !isOwner && enrollment is null)
            return NotFound(new ApiError("course_not_found", "That course does not exist."));

        var unlocked = isOwner || enrollment is not null;
        var lessons = course.Lessons.OrderBy(l => l.Position).ToList();
        var progressByLesson = enrollment?.Progress.ToDictionary(p => p.LessonId) ?? [];

        var lessonDtos = lessons
            .Select(l => l.ToDto(progressByLesson.GetValueOrDefault(l.Id), unlocked, storage))
            .ToArray();

        EnrollmentStateDto? state = null;
        if (enrollment is not null)
        {
            var nextLesson = lessons.FirstOrDefault(l =>
                !progressByLesson.TryGetValue(l.Id, out var p) || !p.Completed);
            state = enrollment.ToState(lessons.Count, nextLesson?.Id);
        }

        var reviews = course.Reviews.ToList();
        var myReview = userId is null ? null : reviews.FirstOrDefault(r => r.StudentId == userId);

        // Reviewer feedback is for the creator and admins, not for students browsing.
        var notes = isOwner
            ? course.ReviewNotes
                .OrderByDescending(n => n.CreatedAt)
                .Select(n => new ReviewNoteDto(n.Id, n.LessonId, n.Lesson?.Title, n.Body,
                    n.Decision, n.AuthorName, n.CreatedAt))
                .ToArray()
            : [];

        var creatorPrefs = await db.UserPreferences.AsNoTracking()
            .FirstOrDefaultAsync(p => p.UserId == course.CreatorId, ct);

        // Newest first, so the faces change as a course picks up students.
        var enrolledPreview = await db.Enrollments.AsNoTracking()
            .Where(e => e.CourseId == course.Id)
            .OrderByDescending(e => e.EnrolledAt)
            .Take(5)
            .Select(e => new ParticipantDto(
                e.StudentId,
                e.Student.FirstName + " " + e.Student.LastName,
                e.Student.AvatarUrl,
                e.EnrolledAt))
            .ToListAsync(ct);

        return Ok(new CourseDetailDto(
            course.Id, course.Title, course.Slug, course.Description, course.Summary, course.ThumbnailUrl,
            course.Category, course.Prerequisites, course.IsFree, course.Price, course.Currency, course.IsPublished,
            course.Creator.ToCreatorSummary(creatorPrefs), lessonDtos, course.Enrollments.Count,
            enrolledPreview, state,
            reviews.ToSummary(), myReview?.ToDto(userId),
            course.ReviewStatus, course.SubmittedForReviewAt, notes));
    }

    /// <summary>
    /// A few courses worth suggesting, in the context of the one being viewed.
    ///
    /// Anonymous visitors get the popular-and-well-rated fallback; a signed-in person gets
    /// their stated interests and enrolment history folded in. Courses they are already
    /// enrolled in, their own courses, and the one they are looking at are all excluded -
    /// recommending something you already have is worse than recommending nothing.
    /// </summary>
    /// <summary>
    /// New courses worth putting in front of the signed-in student, for the overview table.
    ///
    /// Same scoring as the per-course recommendations, with two differences: there is no
    /// course being viewed, and draws are settled by recency rather than popularity - the
    /// panel is about what has just arrived. A student who has told us nothing and enrolled
    /// in nothing scores every candidate at zero, so the list degrades to plain
    /// newest-first, which is the sensible thing to show rather than nothing at all.
    /// </summary>
    [HttpGet("for-you")]
    // The controller is anonymous by default, and this action is about one person.
    [Authorize]
    public async Task<ActionResult<IEnumerable<CourseRecommendationDto>>> ForYou(
        [FromQuery] int take = 10, CancellationToken ct = default)
    {
        take = Math.Clamp(take, 1, 10);
        var userId = User.UserId();

        var interests = await db.UserInterests
            .Where(i => i.UserId == userId)
            .Select(i => i.Category.Name)
            .ToListAsync(ct);

        var mine = await db.Enrollments
            .Where(e => e.StudentId == userId)
            .Select(e => new { e.CourseId, e.Course.Category })
            .ToListAsync(ct);

        var enrolledIds = mine.Select(m => m.CourseId).ToList();
        var enrolledCategories = mine.Select(m => m.Category).Distinct().ToList();

        var candidates = await db.Courses
            .Include(c => c.Creator).Include(c => c.Lessons)
            .Include(c => c.Enrollments).Include(c => c.Reviews)
            .AsSplitQuery()
            .Where(c => c.IsPublished
                     && !enrolledIds.Contains(c.Id)
                     && c.CreatorId != userId)
            .ToListAsync(ct);

        var ranked = Recommender.RankCourses(
            candidates, interests, enrolledCategories, viewing: null, take, newestFirst: true);

        // Avatars only for the rows that survived the ranking.
        var previews = await Mapping.EnrolledPreviewsAsync(
            db, ranked.Select(r => r.Course.Id).ToList(), ct: ct);

        return Ok(ranked
            .Select(r => new CourseRecommendationDto(
                r.Course.ToListItem(previews.GetValueOrDefault(r.Course.Id)), r.Reason))
            .ToArray());
    }

    [HttpGet("{idOrSlug}/recommendations")]
    [AllowAnonymous]
    public async Task<ActionResult<IEnumerable<CourseRecommendationDto>>> Recommendations(
        string idOrSlug, [FromQuery] int take = 3, CancellationToken ct = default)
    {
        take = Math.Clamp(take, 1, 10);

        var viewing = await FindAsync(idOrSlug, ct);
        if (viewing is null) return NotFound(new ApiError("course_not_found", "That course does not exist."));

        Guid? userId = User.Identity?.IsAuthenticated == true ? User.UserId() : null;

        var interests = new List<string>();
        var enrolledCategories = new List<string>();
        var enrolledIds = new List<Guid>();

        if (userId is not null)
        {
            interests = await db.UserInterests
                .Where(i => i.UserId == userId)
                .Select(i => i.Category.Name)
                .ToListAsync(ct);

            var mine = await db.Enrollments
                .Where(e => e.StudentId == userId)
                .Select(e => new { e.CourseId, e.Course.Category })
                .ToListAsync(ct);

            enrolledIds = mine.Select(m => m.CourseId).ToList();
            enrolledCategories = mine.Select(m => m.Category).Distinct().ToList();
        }

        var candidates = await db.Courses
            .Include(c => c.Creator).Include(c => c.Lessons)
            .Include(c => c.Enrollments).Include(c => c.Reviews)
            .AsSplitQuery()
            .Where(c => c.IsPublished
                     && c.Id != viewing.Id
                     && !enrolledIds.Contains(c.Id)
                     && (userId == null || c.CreatorId != userId))
            .ToListAsync(ct);

        return Ok(Recommender.Rank(candidates, interests, enrolledCategories, viewing, take));
    }

    [HttpPost]
    [RequiresPermission(Permission.CreateCourse)]
    public async Task<ActionResult<CourseDetailDto>> Create(UpsertCourseRequest request, CancellationToken ct)
    {
        if (!request.IsFree && request.Price <= 0)
            return BadRequest(new ApiError("price_required", "A paid course needs a price above zero."));

        // Admins publish directly; everyone else goes through review.
        var isAdmin = User.Role() == UserRole.Admin;
        var wantsLive = request.IsPublished;

        if (wantsLive && isAdmin && await PublishCapReachedAsync(null, ct) is { } capError)
            return capError;

        var course = new Course
        {
            CreatorId = User.UserId(),
            Title = request.Title.Trim(),
            Slug = await UniqueSlugAsync(Mapping.Slugify(request.Title), ct),
            Description = request.Description,
            Summary = request.Summary,
            Category = request.Category,
            ThumbnailUrl = request.ThumbnailUrl,
            Prerequisites = request.Prerequisites.Where(p => !string.IsNullOrWhiteSpace(p)).ToList(),
            IsFree = request.IsFree,
            Price = request.IsFree ? 0 : request.Price,
            Currency = request.Currency,
            IsPublished = wantsLive && isAdmin,
            ReviewStatus = wantsLive
                ? (isAdmin ? CourseReviewStatus.Approved : CourseReviewStatus.PendingReview)
                : CourseReviewStatus.Draft,
            SubmittedForReviewAt = wantsLive && !isAdmin ? DateTimeOffset.UtcNow : null,
            ReviewedAt = wantsLive && isAdmin ? DateTimeOffset.UtcNow : null,
            ReviewedById = wantsLive && isAdmin ? User.UserId() : null
        };

        db.Courses.Add(course);
        await db.SaveChangesAsync(ct);
        return CreatedAtAction(nameof(Get), new { idOrSlug = course.Id }, await LoadDetailAsync(course.Id, ct));
    }

    [HttpPut("{id:guid}")]
    [RequiresPermission(Permission.ManageOwnCourses)]
    public async Task<IActionResult> Update(Guid id, UpsertCourseRequest request, CancellationToken ct)
    {
        var course = await db.Courses.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (course is null) return NotFound(new ApiError("course_not_found", "That course does not exist."));
        if (!CanManage(course)) return Forbid();

        if (!request.IsFree && request.Price <= 0)
            return BadRequest(new ApiError("price_required", "A paid course needs a price above zero."));

        var isAdmin = User.Role() == UserRole.Admin;

        // Only a transition from unpublished to published is capped; editing a live course is not.
        if (request.IsPublished && !course.IsPublished && isAdmin
            && await PublishCapReachedAsync(course.Id, ct) is { } capError)
            return capError;

        // Price, category and artwork are presentation. Title, description and lessons are
        // the thing that was reviewed, so only those can invalidate an approval.
        var materialEdit =
            !string.Equals(course.Title, request.Title.Trim(), StringComparison.Ordinal)
            || !string.Equals(course.Description, request.Description, StringComparison.Ordinal)
            || !string.Equals(course.Summary ?? "", request.Summary ?? "", StringComparison.Ordinal);

        course.Title = request.Title.Trim();
        course.Description = request.Description;
        course.Summary = request.Summary;
        course.Category = request.Category;
        course.ThumbnailUrl = request.ThumbnailUrl;
        course.Prerequisites = request.Prerequisites.Where(p => !string.IsNullOrWhiteSpace(p)).ToList();
        course.IsFree = request.IsFree;
        course.Price = request.IsFree ? 0 : request.Price;
        course.Currency = request.Currency;
        course.UpdatedAt = DateTimeOffset.UtcNow;

        if (isAdmin)
        {
            // An admin editing a course can set its visibility outright.
            course.IsPublished = request.IsPublished;
            if (request.IsPublished) course.ReviewStatus = CourseReviewStatus.Approved;
        }
        else if (request.IsPublished && !course.IsPublished)
        {
            // A creator asking to go live is a submission, not a publication.
            if (course.ReviewStatus != CourseReviewStatus.PendingReview)
            {
                course.ReviewStatus = CourseReviewStatus.PendingReview;
                course.SubmittedForReviewAt = DateTimeOffset.UtcNow;
            }
        }
        else if (!request.IsPublished)
        {
            // Creators may always take their own course down.
            course.IsPublished = false;
            if (course.ReviewStatus == CourseReviewStatus.PendingReview)
                course.ReviewStatus = CourseReviewStatus.Draft;
        }

        if (materialEdit) await ApplyReReviewAsync(course, ct);

        await db.SaveChangesAsync(ct);
        return Ok(await LoadDetailAsync(course.Id, ct));
    }

    /// <summary>
    /// Sends a course to an administrator for review. Nothing reaches students without
    /// passing through here first.
    /// </summary>
    [HttpPost("{id:guid}/submit")]
    [RequiresPermission(Permission.ManageOwnCourses)]
    public async Task<IActionResult> SubmitForReview(Guid id, CancellationToken ct)
    {
        var course = await db.Courses.Include(c => c.Lessons)
            .FirstOrDefaultAsync(c => c.Id == id, ct);

        if (course is null) return NotFound(new ApiError("course_not_found", "That course does not exist."));
        if (!CanManage(course)) return Forbid();

        if (course.ReviewStatus == CourseReviewStatus.PendingReview)
            return BadRequest(new ApiError("already_submitted", "This course is already awaiting review."));

        if (course.Lessons.Count == 0)
            return BadRequest(new ApiError("no_lessons", "Add at least one lesson before submitting."));

        if (string.IsNullOrWhiteSpace(course.Description))
            return BadRequest(new ApiError("no_description", "Add a description before submitting."));

        if (await PublishCapReachedAsync(course.Id, ct) is { } capError) return capError;

        course.ReviewStatus = CourseReviewStatus.PendingReview;
        course.SubmittedForReviewAt = DateTimeOffset.UtcNow;
        course.UpdatedAt = DateTimeOffset.UtcNow;

        await db.SaveChangesAsync(ct);
        return Ok(await LoadDetailAsync(course.Id, ct));
    }

    [HttpDelete("{id:guid}")]
    [RequiresPermission(Permission.ManageOwnCourses)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        var course = await db.Courses.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (course is null) return NoContent();
        if (!CanManage(course)) return Forbid();

        db.Courses.Remove(course);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    // ---- Lessons ----

    [HttpPost("{id:guid}/lessons")]
    [RequiresPermission(Permission.ManageOwnCourses)]
    public async Task<IActionResult> AddLesson(Guid id, UpsertLessonRequest request, CancellationToken ct)
    {
        var course = await db.Courses.Include(c => c.Lessons).FirstOrDefaultAsync(c => c.Id == id, ct);
        if (course is null) return NotFound(new ApiError("course_not_found", "That course does not exist."));
        if (!CanManage(course)) return Forbid();

        var lesson = new Lesson
        {
            CourseId = course.Id,
            Title = request.Title.Trim(),
            Description = request.Description,
            Position = request.Position > 0 ? request.Position : course.Lessons.Count + 1,
            VideoUrl = request.VideoUrl,
            DurationSeconds = request.DurationSeconds,
            IsPreview = request.IsPreview,
            Resources = request.Resources.Select(r => new LessonResource
            {
                Kind = r.Kind, Title = r.Title, Url = r.Url, SizeBytes = r.SizeBytes
            }).ToList()
        };

        db.Lessons.Add(lesson);
        course.UpdatedAt = DateTimeOffset.UtcNow;
        await ApplyReReviewAsync(course, ct);

        await db.SaveChangesAsync(ct);
        return Ok(lesson.ToDto(null, true, storage));
    }

    [HttpPut("{id:guid}/lessons/{lessonId:guid}")]
    [RequiresPermission(Permission.ManageOwnCourses)]
    public async Task<IActionResult> UpdateLesson(Guid id, Guid lessonId, UpsertLessonRequest request, CancellationToken ct)
    {
        var course = await db.Courses.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (course is null) return NotFound(new ApiError("course_not_found", "That course does not exist."));
        if (!CanManage(course)) return Forbid();

        var lesson = await db.Lessons.Include(l => l.Resources)
            .FirstOrDefaultAsync(l => l.Id == lessonId && l.CourseId == id, ct);
        if (lesson is null) return NotFound(new ApiError("lesson_not_found", "That lesson does not exist."));

        lesson.Title = request.Title.Trim();
        lesson.Description = request.Description;
        lesson.Position = request.Position;
        lesson.VideoUrl = request.VideoUrl;
        lesson.DurationSeconds = request.DurationSeconds;
        lesson.IsPreview = request.IsPreview;

        // Replaced wholesale, but added explicitly rather than by assigning the navigation
        // property. LessonResource.Id is initialised to a fresh Guid, so a replacement
        // attached through the collection of an already-tracked lesson looks to EF like an
        // existing row: it issues an UPDATE, matches nothing, and the save fails with a
        // concurrency exception. AddRange states the intent and leaves no room for the
        // inference to go wrong.
        db.LessonResources.RemoveRange(lesson.Resources);
        lesson.Resources.Clear();

        db.LessonResources.AddRange(request.Resources.Select(r => new LessonResource
        {
            LessonId = lesson.Id, Kind = r.Kind, Title = r.Title, Url = r.Url, SizeBytes = r.SizeBytes
        }));

        course.UpdatedAt = DateTimeOffset.UtcNow;
        await ApplyReReviewAsync(course, ct);

        await db.SaveChangesAsync(ct);
        return Ok(lesson.ToDto(null, true, storage));
    }

    [HttpDelete("{id:guid}/lessons/{lessonId:guid}")]
    [RequiresPermission(Permission.ManageOwnCourses)]
    public async Task<IActionResult> DeleteLesson(Guid id, Guid lessonId, CancellationToken ct)
    {
        var course = await db.Courses.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (course is null) return NoContent();
        if (!CanManage(course)) return Forbid();

        await db.Lessons.Where(l => l.Id == lessonId && l.CourseId == id).ExecuteDeleteAsync(ct);

        await ApplyReReviewAsync(course, ct);
        await db.SaveChangesAsync(ct);

        return NoContent();
    }

    // ---- helpers ----

    private bool CanManage(Course course) =>
        course.CreatorId == User.UserId() || User.Role() == UserRole.Admin;

    /// <summary>
    /// When the platform requires it, a material change to a published course takes it back
    /// off the catalogue and returns it to the queue.
    ///
    /// Off by default: it is the safe setting, not the convenient one, and turning it on is
    /// a deliberate choice about how much a creator can change after approval. Admin edits
    /// never trigger it - an admin editing a course has already seen it.
    /// </summary>
    private async Task ApplyReReviewAsync(Course course, CancellationToken ct)
    {
        if (User.Role() == UserRole.Admin) return;
        if (!course.IsPublished || course.ReviewStatus != CourseReviewStatus.Approved) return;

        if (await settings.GetIntAsync(SettingKeys.RequireReviewOnEdit, ct) != 1) return;

        course.IsPublished = false;
        course.ReviewStatus = CourseReviewStatus.PendingReview;
        course.SubmittedForReviewAt = DateTimeOffset.UtcNow;
    }

    /// <summary>
    /// Free creators may only keep so many courses published at once. Returns the error to
    /// send, or null when they are under the cap. Zero means unlimited, and admins are exempt.
    /// </summary>
    private async Task<ObjectResult?> PublishCapReachedAsync(Guid? excludingCourseId, CancellationToken ct)
    {
        if (User.Role() == UserRole.Admin || User.Tier() != SubscriptionTier.Free) return null;

        var cap = await settings.GetIntAsync(SettingKeys.FreeCreatorPublishedLimit, ct);
        if (cap <= 0) return null;

        var userId = User.UserId();
        var published = await db.Courses.CountAsync(
            c => c.CreatorId == userId && c.IsPublished && c.Id != excludingCourseId, ct);

        if (published < cap) return null;

        return StatusCode(StatusCodes.Status402PaymentRequired, new ApiError(
            "publish_limit",
            $"The free plan allows {cap} published {(cap == 1 ? "course" : "courses")} at a time. "
            + "Upgrade, or unpublish another first."));
    }

    private Task<Course?> FindAsync(string idOrSlug, CancellationToken ct)
    {
        var query = db.Courses
            .Include(c => c.Creator)
            .Include(c => c.Lessons).ThenInclude(l => l.Resources)
            .Include(c => c.Enrollments)
            .Include(c => c.Reviews).ThenInclude(r => r.Student)
            .Include(c => c.ReviewNotes).ThenInclude(n => n.Lesson)
            .AsSplitQuery();

        return Guid.TryParse(idOrSlug, out var id)
            ? query.FirstOrDefaultAsync(c => c.Id == id, ct)
            : query.FirstOrDefaultAsync(c => c.Slug == idOrSlug, ct);
    }

    private async Task<CourseDetailDto?> LoadDetailAsync(Guid id, CancellationToken ct)
    {
        // Get() returns its payload wrapped in an ObjectResult, so unwrap rather than read .Value.
        var result = await Get(id.ToString(), ct);
        return result.Result is ObjectResult { Value: CourseDetailDto dto } ? dto : result.Value;
    }

    private async Task<string> UniqueSlugAsync(string baseSlug, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(baseSlug)) baseSlug = "course";
        var slug = baseSlug;
        var suffix = 2;
        while (await db.Courses.AnyAsync(c => c.Slug == slug, ct))
            slug = $"{baseSlug}-{suffix++}";
        return slug;
    }
}
