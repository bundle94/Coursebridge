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
        [FromQuery] string? q, [FromQuery] List<string>? category, [FromQuery] bool? free,
        [FromQuery] List<string>? duration, [FromQuery] string? sort,
        [FromQuery] bool excludeEnrolled = false,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 12, CancellationToken ct = default)
    {
        pageSize = Math.Clamp(pageSize, 1, 48);
        page = Math.Max(page, 1);

        var query = db.Courses
            .Include(c => c.Creator).Include(c => c.Lessons)
            .Include(c => c.Enrollments).Include(c => c.Reviews)
            .Where(c => c.IsPublished);

        // For rows that exist to suggest something new. Ignored for a signed-out reader,
        // who is enrolled in nothing by definition.
        if (excludeEnrolled && User.Identity?.IsAuthenticated == true)
        {
            var viewer = User.UserId();
            query = query.Where(c => c.Enrollments.All(e => e.StudentId != viewer));
        }

        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = $"%{q.Trim()}%";
            query = query.Where(c => EF.Functions.ILike(c.Title, term)
                                  || EF.Functions.ILike(c.DescriptionText, term)
                                  || EF.Functions.ILike(c.Category, term));
        }

        // A list rather than one value, so the filter panel can tick several. A single
        // ?category=Design from the category tiles still binds here as a one-item list.
        var categories = category?.Where(c => !string.IsNullOrWhiteSpace(c) && c != "All").ToList();
        if (categories is { Count: > 0 })
            query = query.Where(c => categories.Contains(c.Category));

        // Runtime buckets. Written as captured booleans rather than iterating a list of
        // ranges inside the predicate: EF can translate a constant-folded OR chain, and
        // cannot translate Any() over an in-memory collection of tuples.
        if (duration is { Count: > 0 })
        {
            var under10 = duration.Contains("lt10");
            var tenTo30 = duration.Contains("10to30");
            var thirtyTo60 = duration.Contains("30to60");
            var oneTo2 = duration.Contains("1to2");
            var twoTo3 = duration.Contains("2to3");
            var over3 = duration.Contains("gt3");

            if (under10 || tenTo30 || thirtyTo60 || oneTo2 || twoTo3 || over3)
            {
                query = query.Where(c =>
                    (under10 && c.Lessons.Sum(l => l.DurationSeconds) < 600)
                    || (tenTo30 && c.Lessons.Sum(l => l.DurationSeconds) >= 600
                                && c.Lessons.Sum(l => l.DurationSeconds) < 1800)
                    || (thirtyTo60 && c.Lessons.Sum(l => l.DurationSeconds) >= 1800
                                   && c.Lessons.Sum(l => l.DurationSeconds) < 3600)
                    || (oneTo2 && c.Lessons.Sum(l => l.DurationSeconds) >= 3600
                               && c.Lessons.Sum(l => l.DurationSeconds) < 7200)
                    || (twoTo3 && c.Lessons.Sum(l => l.DurationSeconds) >= 7200
                               && c.Lessons.Sum(l => l.DurationSeconds) < 10800)
                    || (over3 && c.Lessons.Sum(l => l.DurationSeconds) >= 10800));
            }
        }

        if (free is true) query = query.Where(c => c.IsFree);
        if (free is false) query = query.Where(c => !c.IsFree);

        var total = await query.CountAsync(ct);

        // "popular" stays the default, which is the order this endpoint has always used.
        // Both orderings carry a tiebreaker, so paging cannot repeat or skip a course when
        // several share an enrolment count or a publication date.
        query = sort == "new"
            ? query.OrderByDescending(c => c.CreatedAt).ThenBy(c => c.Id)
            : query.OrderByDescending(c => c.Enrollments.Count)
                   .ThenByDescending(c => c.CreatedAt).ThenBy(c => c.Id);

        var items = await query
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
    /// What people are actually watching this week, most learners first.
    ///
    /// Counted as distinct people rather than seconds: one person leaving a tab open all
    /// afternoon is not a trend, and "how many are learning this" is the question the row
    /// is asking. Falls back to all-time enrolments when the week is quiet, so a new
    /// platform or a slow holiday week still has something to show.
    /// </summary>
    [HttpGet("trending")]
    [AllowAnonymous]
    public async Task<ActionResult<TrendingDto>> Trending(
        [FromQuery] int take = 10, CancellationToken ct = default)
    {
        take = Math.Clamp(take, 1, 20);

        // Calendar week, Monday-first, matching the learning strip rather than a rolling
        // seven days - the two should not disagree about what "this week" means.
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var monday = today.AddDays(-(((int)today.DayOfWeek + 6) % 7));

        var counted = await db.DailyWatch
            .Where(d => d.Day >= monday && d.Seconds > 0 && d.Course.IsPublished)
            .GroupBy(d => d.CourseId)
            .Select(g => new { CourseId = g.Key, Learners = g.Select(x => x.UserId).Distinct().Count() })
            .OrderByDescending(x => x.Learners)
            .Take(take)
            .ToListAsync(ct);

        var thisWeek = counted.Count > 0;

        var ids = thisWeek
            ? counted.Select(x => x.CourseId).ToList()
            : await db.Courses
                .Where(c => c.IsPublished)
                .OrderByDescending(c => c.Enrollments.Count)
                .ThenByDescending(c => c.CreatedAt)
                .Select(c => c.Id)
                .Take(take)
                .ToListAsync(ct);

        if (ids.Count == 0) return Ok(new TrendingDto([], false));

        var courses = await db.Courses
            .Include(c => c.Creator).Include(c => c.Lessons)
            .Include(c => c.Enrollments).Include(c => c.Reviews)
            .AsSplitQuery()
            .Where(c => ids.Contains(c.Id))
            .ToListAsync(ct);

        var previews = await Mapping.EnrolledPreviewsAsync(db, ids, ct: ct);
        var learners = counted.ToDictionary(x => x.CourseId, x => x.Learners);

        // Ordered by the id list, since the database returns them however it likes.
        var items = ids
            .Select(id => courses.FirstOrDefault(c => c.Id == id))
            .Where(c => c is not null)
            .Select(c => new TrendingCourseDto(
                c!.ToListItem(previews.GetValueOrDefault(c.Id)),
                learners.TryGetValue(c.Id, out var n) ? n : c.Enrollments.Count))
            .ToArray();

        return Ok(new TrendingDto(items, thisWeek));
    }

    /// <summary>
    /// The categories this person is actually learning in: one tab per category they hold
    /// at least one enrolment in, and only where that category still has a published
    /// course they have not taken.
    ///
    /// Both halves of that matter. Tabs built from stated interests, or from the whole
    /// catalogue when someone had none, claimed a relationship that did not exist - and a
    /// tab that opens onto nothing but courses you are already enrolled in is worse than
    /// one fewer tab. Someone with no enrolments gets an empty list, and the row that
    /// calls this hides itself.
    /// </summary>
    [HttpGet("categories/enrolled")]
    [Authorize]
    public async Task<ActionResult<IEnumerable<string>>> EnrolledCategories(CancellationToken ct)
    {
        var userId = User.UserId();

        var mine = await db.Enrollments
            .Where(e => e.StudentId == userId)
            .Select(e => e.Course.Category)
            .Distinct()
            .ToListAsync(ct);

        if (mine.Count == 0) return Ok(Array.Empty<string>());

        var withSomethingLeft = await db.Courses
            .Where(c => c.IsPublished
                     && mine.Contains(c.Category)
                     && c.Enrollments.All(e => e.StudentId != userId))
            .Select(c => c.Category)
            .Distinct()
            .ToListAsync(ct);

        // Admin order where the category is still configured, alphabetical after that,
        // matching how the catalogue tiles are sorted.
        var order = await db.CourseCategories.ToDictionaryAsync(c => c.Name, c => c.Position, ct);

        return Ok(withSomethingLeft
            .OrderBy(name => order.TryGetValue(name, out var position) ? position : int.MaxValue)
            .ThenBy(name => name)
            .ToArray());
    }

    /// <summary>
    /// What the platform takes from a paid enrolment, so the course form can tell a
    /// creator what they will actually be paid before they commit to a price.
    ///
    /// The rate itself is an admin setting, and the admin endpoint that exposes it needs
    /// ManageSubscriptions. A creator cannot have that, but quoting them a number they
    /// cannot see the basis of is worse than exposing one figure they are party to anyway.
    /// </summary>
    [HttpGet("pricing-terms")]
    [RequiresPermission(Permission.CreateCourse)]
    public async Task<ActionResult<PricingTermsDto>> PricingTerms(CancellationToken ct) =>
        Ok(new PricingTermsDto(
            await settings.GetAsync(SettingKeys.PlatformCommissionPercent, ct),
            await settings.GetAsync(SettingKeys.PlatformCommissionCap, ct),
            await settings.GetAsync(SettingKeys.PlatformOrderFee, ct),
            "EUR"));

    [HttpGet("categories/summary")]
    [AllowAnonymous]
    public async Task<ActionResult<IEnumerable<CategoryCountDto>>> CategorySummary(CancellationToken ct)
    {
        var counts = await db.Courses
            .Where(c => c.IsPublished)
            .GroupBy(c => c.Category)
            .Select(g => new { Name = g.Key, Count = g.Count() })
            .ToListAsync(ct);

        var order = await db.CourseCategories
            .ToDictionaryAsync(c => c.Name, c => c.Position, ct);

        var items = counts
            .OrderBy(c => order.TryGetValue(c.Name, out var position) ? position : int.MaxValue)
            .ThenBy(c => c.Name)
            .Select(c => new CategoryCountDto(c.Name, c.Count))
            .ToArray();

        return Ok(items);
    }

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

        // Faces for the studio rows, fetched once for the whole list rather than per card.
        var previews = await Mapping.EnrolledPreviewsAsync(db, courses.Select(c => c.Id).ToList(), ct: ct);

        return Ok(courses.Select(c => c.ToListItem(previews.GetValueOrDefault(c.Id))).ToArray());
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
            course.Category, course.Prerequisites.ToDtos(), course.IsFree, course.Price, course.Currency, course.IsPublished,
            course.Creator.ToCreatorSummary(creatorPrefs),
            course.Sections.OrderBy(x => x.Position)
                .Select(x => new CourseSectionDto(x.Id, x.Title, x.Position)).ToArray(),
            lessonDtos, course.Enrollments.Count,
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
            Description = RichText.Clean(request.Description),
            DescriptionText = RichText.ToPlainText(request.Description),
            Summary = request.Summary,
            Category = request.Category,
            ThumbnailUrl = request.ThumbnailUrl,
            Prerequisites = await BuildPrerequisitesAsync(request.Prerequisites, null, ct),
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
            || !string.Equals(course.Description, RichText.Clean(request.Description), StringComparison.Ordinal)
            || !string.Equals(course.Summary ?? "", request.Summary ?? "", StringComparison.Ordinal);

        course.Title = request.Title.Trim();
        course.Description = RichText.Clean(request.Description);
        course.DescriptionText = RichText.ToPlainText(request.Description);
        course.Summary = request.Summary;
        course.Category = request.Category;
        course.ThumbnailUrl = request.ThumbnailUrl;
        // Replaced wholesale. Deleted by query rather than through the navigation, because
        // the course is not loaded with its prerequisites here and RemoveRange over an
        // unloaded collection silently removes nothing - which left the old rows behind
        // alongside the new ones. Added explicitly for the lesson-resource reason: a fresh
        // non-default Guid attached to a tracked parent reads to EF as an UPDATE.
        await db.CoursePrerequisites.Where(p => p.CourseId == course.Id).ExecuteDeleteAsync(ct);
        course.Prerequisites.Clear();
        db.CoursePrerequisites.AddRange(
            await BuildPrerequisitesAsync(request.Prerequisites, course.Id, ct));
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

    /// <summary>
    /// Live courses matching a term, as typeahead rows for the prerequisite picker.
    ///
    /// Separate from Browse rather than a flag on it: Browse loads creators, lessons,
    /// enrolments and reviews to build a card, and a dropdown that fires on every
    /// keystroke has no business doing any of that.
    /// </summary>
    [HttpGet("search")]
    [AllowAnonymous]
    public async Task<ActionResult<IEnumerable<CourseOptionDto>>> Search(
        [FromQuery] string? q, [FromQuery] Guid? exclude, [FromQuery] int take = 8,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(q) || q.Trim().Length < 2) return Ok(Array.Empty<CourseOptionDto>());

        var term = $"%{q.Trim()}%";
        var rows = await db.Courses.AsNoTracking()
            .Where(c => c.IsPublished && c.Id != exclude && EF.Functions.ILike(c.Title, term))
            .OrderByDescending(c => c.Enrollments.Count)
            .Take(Math.Clamp(take, 1, 20))
            .Select(c => new CourseOptionDto(c.Id, c.Title, c.Slug, c.Category))
            .ToListAsync(ct);

        return Ok(rows);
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
            SectionId = await ValidSectionAsync(course.Id, request.SectionId, ct),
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

        await QueueTranscriptionAsync(lesson, ct);

        db.Lessons.Add(lesson);
        course.UpdatedAt = DateTimeOffset.UtcNow;
        await ApplyReReviewAsync(course, ct);

        await db.SaveChangesAsync(ct);
        await RenumberAsync(course.Id, ct);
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

        var previousVideoUrl = lesson.VideoUrl;

        lesson.SectionId = await ValidSectionAsync(id, request.SectionId, ct);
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

        // Read from the request, not from the cleared navigation: the new resources are
        // tracked but not yet saved, so the entity's own collection is empty here.
        var hasCaptions = request.Resources.Any(r => r.Kind == LessonResourceKind.Captions);
        await QueueTranscriptionAsync(lesson, ct, hasCaptions, previousVideoUrl);

        course.UpdatedAt = DateTimeOffset.UtcNow;
        await ApplyReReviewAsync(course, ct);

        await db.SaveChangesAsync(ct);
        await RenumberAsync(id, ct);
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
        await RenumberAsync(id, ct);

        return NoContent();
    }

    /// <summary>
    /// Puts a lesson back in the transcription queue after a failure, clearing the
    /// attempt count. The creator is the one looking at the error, so the retry lives
    /// with them rather than in the admin screen.
    /// </summary>
    [HttpPost("{id:guid}/lessons/{lessonId:guid}/transcribe")]
    [RequiresPermission(Permission.ManageOwnCourses)]
    public async Task<IActionResult> Transcribe(Guid id, Guid lessonId, CancellationToken ct)
    {
        var course = await db.Courses.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (course is null) return NotFound(new ApiError("course_not_found", "That course does not exist."));
        if (!CanManage(course)) return Forbid();

        if (!await settings.GetBoolAsync(SettingKeys.TranscriptionEnabled, ct))
            return BadRequest(new ApiError("transcription_off", "Automatic captions are switched off."));

        var lesson = await db.Lessons.Include(l => l.Resources)
            .FirstOrDefaultAsync(l => l.Id == lessonId && l.CourseId == id, ct);
        if (lesson is null) return NotFound(new ApiError("lesson_not_found", "That lesson does not exist."));

        if (string.IsNullOrWhiteSpace(lesson.VideoUrl))
            return BadRequest(new ApiError("no_video", "This lesson has no video to transcribe."));

        if (lesson.Resources.Any(r => r.Kind == LessonResourceKind.Captions))
            return BadRequest(new ApiError("already_captioned",
                "Remove the existing captions first - a track you uploaded is never replaced."));

        lesson.TranscriptionStatus = TranscriptionStatus.Queued;
        lesson.TranscriptionError = null;
        lesson.TranscriptionAttempts = 0;
        await db.SaveChangesAsync(ct);

        return NoContent();
    }

    // ---- Sections ----

    [HttpPost("{id:guid}/sections")]
    [RequiresPermission(Permission.ManageOwnCourses)]
    public async Task<IActionResult> AddSection(Guid id, UpsertSectionRequest request, CancellationToken ct)
    {
        var course = await db.Courses.Include(c => c.Sections).FirstOrDefaultAsync(c => c.Id == id, ct);
        if (course is null) return NotFound(new ApiError("course_not_found", "That course does not exist."));
        if (!CanManage(course)) return Forbid();

        var section = new CourseSection
        {
            CourseId = course.Id,
            Title = request.Title.Trim(),
            Position = course.Sections.Count == 0 ? 1 : course.Sections.Max(x => x.Position) + 1,
        };

        // Added explicitly rather than through course.Sections: the id is already a non-default
        // Guid, and EF reads a non-default key on a tracked parent's collection as an existing
        // row to UPDATE. The same trap that broke lesson resources.
        db.CourseSections.Add(section);
        course.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);

        return Ok(new CourseSectionDto(section.Id, section.Title, section.Position));
    }

    [HttpPut("{id:guid}/sections/{sectionId:guid}")]
    [RequiresPermission(Permission.ManageOwnCourses)]
    public async Task<IActionResult> RenameSection(
        Guid id, Guid sectionId, UpsertSectionRequest request, CancellationToken ct)
    {
        var course = await db.Courses.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (course is null) return NotFound(new ApiError("course_not_found", "That course does not exist."));
        if (!CanManage(course)) return Forbid();

        var section = await db.CourseSections.FirstOrDefaultAsync(x => x.Id == sectionId && x.CourseId == id, ct);
        if (section is null) return NotFound(new ApiError("section_not_found", "That section does not exist."));

        section.Title = request.Title.Trim();
        course.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);

        return Ok(new CourseSectionDto(section.Id, section.Title, section.Position));
    }

    /// <summary>
    /// Deletes the heading, not the teaching. The lessons under it become ungrouped, which
    /// is why the foreign key is SetNull - a creator reorganising their curriculum must
    /// never lose a lesson to a mis-click on a section.
    /// </summary>
    [HttpDelete("{id:guid}/sections/{sectionId:guid}")]
    [RequiresPermission(Permission.ManageOwnCourses)]
    public async Task<IActionResult> DeleteSection(Guid id, Guid sectionId, CancellationToken ct)
    {
        var course = await db.Courses.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (course is null) return NoContent();
        if (!CanManage(course)) return Forbid();

        await db.Lessons.Where(l => l.CourseId == id && l.SectionId == sectionId)
            .ExecuteUpdateAsync(set => set.SetProperty(l => l.SectionId, (Guid?)null), ct);
        await db.CourseSections.Where(x => x.Id == sectionId && x.CourseId == id).ExecuteDeleteAsync(ct);

        course.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        await ResequenceSectionsAsync(id, ct);
        await RenumberAsync(id, ct);

        return NoContent();
    }

    /// <summary>
    /// The whole running order in one call. The client sends the section ids as it wants
    /// them read; anything it leaves out keeps its place at the end.
    /// </summary>
    [HttpPut("{id:guid}/sections/order")]
    [RequiresPermission(Permission.ManageOwnCourses)]
    public async Task<IActionResult> ReorderSections(Guid id, List<Guid> order, CancellationToken ct)
    {
        var course = await db.Courses.Include(c => c.Sections).FirstOrDefaultAsync(c => c.Id == id, ct);
        if (course is null) return NotFound(new ApiError("course_not_found", "That course does not exist."));
        if (!CanManage(course)) return Forbid();

        var ranked = order.Select((sectionId, i) => (sectionId, i)).ToDictionary(x => x.sectionId, x => x.i);
        var position = 1;
        foreach (var section in course.Sections
                     .OrderBy(x => ranked.TryGetValue(x.Id, out var rank) ? rank : int.MaxValue)
                     .ThenBy(x => x.Position))
            section.Position = position++;

        course.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        await RenumberAsync(id, ct);

        return NoContent();
    }

    // ---- helpers ----

    /// <summary>
    /// Trims the blanks, numbers what is left, and keeps a link only when it points at a
    /// real course - a stale or made-up id degrades the entry to plain text rather than
    /// storing a pointer to nothing.
    /// </summary>
    private async Task<List<CoursePrerequisite>> BuildPrerequisitesAsync(
        IReadOnlyCollection<PrerequisiteInput> input, Guid? courseId, CancellationToken ct)
    {
        var wanted = input.Where(i => i.CourseId is not null).Select(i => i.CourseId!.Value).Distinct().ToList();

        // One query for every id rather than one per entry, and a course can never be its
        // own prerequisite.
        var real = wanted.Count == 0
            ? []
            : (await db.Courses.Where(c => wanted.Contains(c.Id) && c.Id != courseId)
                .Select(c => c.Id).ToListAsync(ct)).ToHashSet();

        var rows = new List<CoursePrerequisite>();
        var position = 1;

        foreach (var item in input)
        {
            if (string.IsNullOrWhiteSpace(item.Text)) continue;

            rows.Add(new CoursePrerequisite
            {
                CourseId = courseId ?? Guid.Empty,
                Text = item.Text.Trim(),
                LinkedCourseId = item.CourseId is { } id && real.Contains(id) ? id : null,
                Position = position++,
            });
        }

        return rows;
    }

    /// <summary>
    /// Marks a lesson for automatic captions, if it should have them.
    ///
    /// Four things have to be true: the platform has the feature on, the lesson has a
    /// video, nobody has attached a track by hand, and the video has actually changed.
    /// The last one matters because a creator editing a title should not re-run - and
    /// re-pay for - recognition on a video that is already captioned.
    /// </summary>
    private async Task QueueTranscriptionAsync(
        Lesson lesson, CancellationToken ct, bool? hasCaptions = null, string? previousVideoUrl = null)
    {
        var captioned = hasCaptions ?? lesson.Resources.Any(r => r.Kind == LessonResourceKind.Captions);

        if (captioned || string.IsNullOrWhiteSpace(lesson.VideoUrl))
        {
            // Nothing to do, and any earlier queued job is now moot.
            if (lesson.TranscriptionStatus is TranscriptionStatus.Queued)
                lesson.TranscriptionStatus = TranscriptionStatus.None;
            return;
        }

        if (!await settings.GetBoolAsync(SettingKeys.TranscriptionEnabled, ct)) return;

        // Running means the worker already has it; leaving it alone avoids a double spend.
        if (lesson.TranscriptionStatus is TranscriptionStatus.Running) return;

        // A video that has already been through recognition is only re-sent when it is a
        // different video. Otherwise renaming a lesson would quietly buy a second
        // transcription of the same audio, and a failure that was the video's own fault
        // would be retried on every save for ever.
        var sameVideo = string.Equals(previousVideoUrl, lesson.VideoUrl, StringComparison.Ordinal);
        if (sameVideo && lesson.TranscriptionStatus is TranscriptionStatus.Ready or TranscriptionStatus.Failed)
            return;

        lesson.TranscriptionStatus = TranscriptionStatus.Queued;
        lesson.TranscriptionError = null;
        lesson.TranscriptionAttempts = 0;
    }

    private bool CanManage(Course course) =>
        course.CreatorId == User.UserId() || User.Role() == UserRole.Admin;

    /// <summary>
    /// Accepts a section id only if it belongs to this course, so a mistyped or stale id
    /// files the lesson as ungrouped rather than attaching it to someone else's section.
    /// </summary>
    private async Task<Guid?> ValidSectionAsync(Guid courseId, Guid? sectionId, CancellationToken ct)
    {
        if (sectionId is null) return null;
        var belongs = await db.CourseSections.AnyAsync(x => x.Id == sectionId && x.CourseId == courseId, ct);
        return belongs ? sectionId : null;
    }

    /// <summary>Closes any gaps left in the section order by a deletion.</summary>
    private async Task ResequenceSectionsAsync(Guid courseId, CancellationToken ct)
    {
        var sections = await db.CourseSections.Where(x => x.CourseId == courseId)
            .OrderBy(x => x.Position).ToListAsync(ct);

        var position = 1;
        foreach (var section in sections) section.Position = position++;
        await db.SaveChangesAsync(ct);
    }

    /// <summary>
    /// Rewrites every lesson position in the course as 1..n, reading sections in order and
    /// ungrouped lessons last.
    ///
    /// Sections are presentation; Position is the sequence a student actually moves through,
    /// and everything downstream - next/previous, "resume where you left off", the progress
    /// percentage - reads Position alone. Renumbering after every change keeps the two from
    /// ever telling different stories, and means no other code has to learn about sections.
    /// </summary>
    private async Task RenumberAsync(Guid courseId, CancellationToken ct)
    {
        var sectionOrder = await db.CourseSections.Where(x => x.CourseId == courseId)
            .ToDictionaryAsync(x => x.Id, x => x.Position, ct);

        var lessons = await db.Lessons.Where(l => l.CourseId == courseId).ToListAsync(ct);

        var position = 1;
        foreach (var lesson in lessons
                     .OrderBy(l => l.SectionId is not null && sectionOrder.TryGetValue(l.SectionId.Value, out var p)
                         ? p
                         : int.MaxValue)
                     .ThenBy(l => l.Position))
            lesson.Position = position++;

        await db.SaveChangesAsync(ct);
    }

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
            .Include(c => c.Prerequisites).ThenInclude(p => p.LinkedCourse)
            .Include(c => c.Sections)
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
