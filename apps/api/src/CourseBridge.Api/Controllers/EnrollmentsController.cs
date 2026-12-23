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
[Route("api/enrollments")]
[Authorize]
public class EnrollmentsController(CourseBridgeDbContext db, PlatformSettings settings) : ControllerBase
{
    /// <summary>Everything the signed-in student is enrolled in, with progress.</summary>
    /// <summary>
    /// The caller's enrolments, filtered, sorted and paged.
    ///
    /// Sorting and paging are done here rather than in the browser because a page of
    /// results cannot be sorted correctly by the client - it would only ever be reordering
    /// the slice it happens to hold.
    /// </summary>
    [HttpGet]
    public async Task<ActionResult<MyLearningResponse>> Mine(
        [FromQuery] EnrolmentFilter filter = EnrolmentFilter.All,
        [FromQuery] EnrolmentSort sort = EnrolmentSort.LastWatched,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 12,
        CancellationToken ct = default)
    {
        var userId = User.UserId();
        pageSize = Math.Clamp(pageSize, 1, 50);
        page = Math.Max(page, 1);

        var enrollments = await db.Enrollments
            .Where(e => e.StudentId == userId)
            .Include(e => e.Progress)
            .Include(e => e.Course).ThenInclude(c => c.Creator)
            .Include(e => e.Course).ThenInclude(c => c.Lessons)
            .Include(e => e.Course).ThenInclude(c => c.Enrollments)
            .Include(e => e.Course).ThenInclude(c => c.Reviews)
            .AsSplitQuery()
            .ToListAsync(ct);

        // Shaped once, then filtered and sorted in memory. Percent complete depends on the
        // lesson count and the progress rows together, which SQL would have to recompute
        // for the filter, the sort and the counts separately.
        var previews = await Mapping.EnrolledPreviewsAsync(
            db, enrollments.Select(e => e.CourseId).ToList(), ct: ct);

        var shaped = enrollments.Select(e =>
        {
            var lessons = e.Course.Lessons.OrderBy(l => l.Position).ToList();
            var done = e.Progress.Where(p => p.Completed).Select(p => p.LessonId).ToHashSet();
            var next = lessons.FirstOrDefault(l => !done.Contains(l.Id));
            var lastWatched = e.Progress.Count == 0
                ? (DateTimeOffset?)null
                : e.Progress.Max(p => p.UpdatedAt);

            return new EnrolledCourseDto(
                e.Course.ToListItem(previews.GetValueOrDefault(e.CourseId)),
                e.ToState(lessons.Count, next?.Id),
                next?.Title,
                lastWatched);
        }).ToList();

        var counts = new EnrolmentCountsDto(
            shaped.Count,
            shaped.Count(x => x.State.PercentComplete > 0 && x.State.PercentComplete < 100),
            shaped.Count(x => x.State.PercentComplete == 100));

        var filtered = filter switch
        {
            EnrolmentFilter.InProgress =>
                shaped.Where(x => x.State.PercentComplete > 0 && x.State.PercentComplete < 100),
            EnrolmentFilter.Completed => shaped.Where(x => x.State.PercentComplete == 100),
            _ => shaped,
        };

        filtered = sort switch
        {
            // Never-opened courses sort last rather than first, which is what a null would do.
            EnrolmentSort.LastWatched =>
                filtered.OrderByDescending(x => x.LastWatchedAt ?? DateTimeOffset.MinValue)
                        .ThenByDescending(x => x.State.EnrolledAt),
            EnrolmentSort.Title => filtered.OrderBy(x => x.Course.Title, StringComparer.OrdinalIgnoreCase),
            EnrolmentSort.Progress => filtered.OrderByDescending(x => x.State.PercentComplete)
                                              .ThenBy(x => x.Course.Title),
            _ => filtered.OrderByDescending(x => x.State.EnrolledAt),
        };

        var ordered = filtered.ToList();
        var items = ordered.Skip((page - 1) * pageSize).Take(pageSize).ToArray();

        return Ok(new MyLearningResponse(items, ordered.Count, page, pageSize, counts));
    }

    /// <summary>
    /// Time actually watched, plus what it adds up to. Read from the daily totals rather
    /// than from lesson progress - see <see cref="DailyWatch"/> for why those are not the
    /// same number.
    /// </summary>
    [HttpGet("stats")]
    public async Task<ActionResult<LearningStatsDto>> Stats(CancellationToken ct)
    {
        var userId = User.UserId();
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var monthStart = new DateOnly(today.Year, today.Month, 1);

        var thisMonth = await db.DailyWatch
            .Where(d => d.UserId == userId && d.Day >= monthStart)
            .ToListAsync(ct);

        var allTime = await db.DailyWatch
            .Where(d => d.UserId == userId)
            .SumAsync(d => (int?)d.Seconds, ct) ?? 0;

        var since = await db.DailyWatch
            .Where(d => d.UserId == userId)
            .OrderBy(d => d.Day)
            .Select(d => (DateOnly?)d.Day)
            .FirstOrDefaultAsync(ct);

        var lessonsCompleted = await db.LessonProgress
            .CountAsync(p => p.Completed && p.Enrollment.StudentId == userId, ct);

        var coursesCompleted = await db.Enrollments
            .CountAsync(e => e.StudentId == userId && e.CompletedAt != null, ct);

        return Ok(new LearningStatsDto(
            thisMonth.Sum(d => d.Seconds),
            allTime,
            thisMonth.Count(d => d.Seconds > 0),
            lessonsCompleted,
            coursesCompleted,
            since));
    }

    [HttpPost("{courseId:guid}")]
    [RequiresPermission(Permission.EnrollInFreeCourse)]
    public async Task<IActionResult> Enroll(Guid courseId, CancellationToken ct)
    {
        var userId = User.UserId();
        var course = await db.Courses.Include(c => c.Lessons).FirstOrDefaultAsync(c => c.Id == courseId, ct);

        if (course is null || !course.IsPublished)
            return NotFound(new ApiError("course_not_found", "That course is not available."));

        if (course.CreatorId == userId)
            return BadRequest(new ApiError("own_course", "You cannot enrol in your own course."));

        if (!course.IsFree && !User.Has(Permission.EnrollInPaidCourse))
            return Forbid();

        var existing = await db.Enrollments
            .Include(e => e.Progress)
            .FirstOrDefaultAsync(e => e.CourseId == courseId && e.StudentId == userId, ct);

        if (existing is not null)
            return Ok(existing.ToState(course.Lessons.Count, course.Lessons.OrderBy(l => l.Position).FirstOrDefault()?.Id));

        // Free-tier cap, if one is configured. Zero means unlimited.
        if (User.Tier() == SubscriptionTier.Free && User.Role() == UserRole.Student)
        {
            var cap = await settings.GetIntAsync(SettingKeys.FreeStudentEnrolmentLimit, ct);
            if (cap > 0)
            {
                var current = await db.Enrollments.CountAsync(e => e.StudentId == userId, ct);
                if (current >= cap)
                    return StatusCode(StatusCodes.Status402PaymentRequired, new ApiError(
                        "enrolment_limit",
                        $"The free plan covers {cap} {(cap == 1 ? "course" : "courses")} at a time. "
                        + "Upgrade to enrol in more."));
            }
        }

        // A real deployment settles payment here before the row is written.
        var amount = course.IsFree ? 0 : course.Price;
        var commission = await settings.GetAsync(SettingKeys.PlatformCommissionPercent, ct);
        var fee = Math.Round(amount * commission / 100m, 2);

        var enrollment = new Enrollment
        {
            StudentId = userId,
            CourseId = courseId,
            AmountPaid = amount,
            // Snapshotted: a later rate change must not rewrite what the creator earned.
            PlatformFee = fee,
            CreatorEarnings = amount - fee
        };

        db.Enrollments.Add(enrollment);
        await db.SaveChangesAsync(ct);

        var first = course.Lessons.OrderBy(l => l.Position).FirstOrDefault();
        return Ok(enrollment.ToState(course.Lessons.Count, first?.Id));
    }

    /// <summary>
    /// Records playback position for a lesson. Called periodically by the player, and once
    /// more when the lesson is marked finished.
    /// </summary>
    [HttpPost("{courseId:guid}/progress")]
    [RequiresPermission(Permission.TrackOwnProgress)]
    public async Task<ActionResult<EnrollmentStateDto>> RecordProgress(
        Guid courseId, ProgressPingRequest request, CancellationToken ct)
    {
        var userId = User.UserId();
        var enrollment = await db.Enrollments
            .Include(e => e.Progress)
            .FirstOrDefaultAsync(e => e.CourseId == courseId && e.StudentId == userId, ct);

        if (enrollment is null)
            return NotFound(new ApiError("not_enrolled", "Enrol in the course first."));

        var lesson = await db.Lessons.FirstOrDefaultAsync(l => l.Id == request.LessonId && l.CourseId == courseId, ct);
        if (lesson is null)
            return NotFound(new ApiError("lesson_not_found", "That lesson is not part of this course."));

        var progress = enrollment.Progress.FirstOrDefault(p => p.LessonId == lesson.Id);
        if (progress is null)
        {
            progress = new LessonProgress { EnrollmentId = enrollment.Id, LessonId = lesson.Id };
            db.LessonProgress.Add(progress);
            enrollment.Progress.Add(progress);
        }

        // Scrubbing backwards must not lose the furthest point already reached.
        var furthestBefore = progress.SecondsWatched;
        progress.SecondsWatched = Math.Max(progress.SecondsWatched, request.SecondsWatched);
        progress.UpdatedAt = DateTimeOffset.UtcNow;

        // Only new ground counts towards time watched. Re-watching the same minute, or
        // scrubbing back and forth, adds nothing - which is the behaviour you want from a
        // figure someone is meant to trust.
        var gained = progress.SecondsWatched - furthestBefore;
        if (gained > 0) await AddWatchTimeAsync(userId, courseId, gained, ct);

        // A lesson also auto-completes once enough of its runtime has been watched.
        var threshold = (double)await settings.GetAsync(SettingKeys.LessonCompletionPercent, ct) / 100.0;
        var watchedEnough = lesson.DurationSeconds > 0
            && progress.SecondsWatched >= lesson.DurationSeconds * threshold;

        if ((request.Completed || watchedEnough) && !progress.Completed)
        {
            progress.Completed = true;
            progress.CompletedAt = DateTimeOffset.UtcNow;
        }

        var lessons = await db.Lessons.Where(l => l.CourseId == courseId)
            .OrderBy(l => l.Position).Select(l => l.Id).ToListAsync(ct);

        var completedIds = enrollment.Progress.Where(p => p.Completed).Select(p => p.LessonId).ToHashSet();
        if (lessons.Count > 0 && completedIds.Count >= lessons.Count && enrollment.CompletedAt is null)
            enrollment.CompletedAt = DateTimeOffset.UtcNow;

        await db.SaveChangesAsync(ct);

        var nextLessonId = lessons.FirstOrDefault(id => !completedIds.Contains(id));
        return Ok(enrollment.ToState(lessons.Count, nextLessonId == Guid.Empty ? null : nextLessonId));
    }

    /// <summary>Roster for a creator: who is enrolled in one of their courses and how far along.</summary>
    /// <summary>
    /// Adds to today's running total. Upserted by hand rather than with a tracked entity:
    /// progress pings arrive every few seconds and two in flight at once would otherwise
    /// race, with the second overwriting the first's addition.
    /// </summary>
    private async Task AddWatchTimeAsync(Guid userId, Guid courseId, int seconds, CancellationToken ct)
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);

        var rows = await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO daily_watch ("UserId", "Day", "CourseId", "Seconds")
            VALUES ({userId}, {today}, {courseId}, {seconds})
            ON CONFLICT ("UserId", "Day", "CourseId")
            DO UPDATE SET "Seconds" = daily_watch."Seconds" + {seconds}
            """, ct);

        _ = rows;
    }

    /// <summary>
    /// Watch time split by course category over a trailing window, for the overview chart.
    ///
    /// The buckets are chosen so each range reads at a glance rather than being faithful to
    /// the calendar: seven days, six weeks, twelve months. Categories beyond the top three
    /// are folded into "Other" - the series are told apart by colour, and four categorical
    /// hues cannot be kept distinguishable for colour-blind readers.
    /// </summary>
    [HttpGet("watch-series")]
    public async Task<ActionResult<WatchSeriesDto>> WatchSeries(
        [FromQuery] WatchRange range = WatchRange.Week,
        CancellationToken ct = default)
    {
        const int TopCategories = 3;

        var userId = User.UserId();
        var today = DateOnly.FromDateTime(DateTime.UtcNow);

        // (bucket label, first day in the bucket, first day after it)
        var buckets = new List<(string Label, DateOnly From, DateOnly To)>();

        switch (range)
        {
            case WatchRange.Month:
                // Six weeks, each running Monday to Sunday and ending with the current one.
                var thisMonday = today.AddDays(-((int)today.DayOfWeek + 6) % 7);
                for (var i = 5; i >= 0; i--)
                {
                    var from = thisMonday.AddDays(-7 * i);
                    buckets.Add((from.ToString("d MMM"), from, from.AddDays(7)));
                }
                break;

            case WatchRange.Year:
                var thisMonth = new DateOnly(today.Year, today.Month, 1);
                for (var i = 11; i >= 0; i--)
                {
                    var from = thisMonth.AddMonths(-i);
                    buckets.Add((from.ToString("MMM"), from, from.AddMonths(1)));
                }
                break;

            default:
                for (var i = 6; i >= 0; i--)
                {
                    var day = today.AddDays(-i);
                    buckets.Add((day.DayOfWeek.ToString()[..3], day, day.AddDays(1)));
                }
                break;
        }

        var windowStart = buckets[0].From;

        var rows = await db.DailyWatch
            .Where(d => d.UserId == userId && d.Day >= windowStart)
            .Select(d => new { d.Day, d.Seconds, Category = d.Course.Category })
            .ToListAsync(ct);

        // Biggest categories first, so the fold into "Other" drops the smallest.
        var ranked = rows
            .GroupBy(r => r.Category)
            .OrderByDescending(g => g.Sum(r => r.Seconds))
            .ThenBy(g => g.Key, StringComparer.OrdinalIgnoreCase)
            .Select(g => g.Key)
            .ToList();

        var named = ranked.Take(TopCategories).ToList();
        var folded = ranked.Count > TopCategories;

        string Slot(string category) => named.Contains(category) ? category : "Other";

        var labels = buckets.Select(b => b.Label).ToArray();
        var series = named
            .Concat(folded ? new[] { "Other" } : Array.Empty<string>())
            .Select(name => new WatchSeriesEntryDto(
                name,
                buckets.Select(b => rows
                    .Where(r => Slot(r.Category) == name && r.Day >= b.From && r.Day < b.To)
                    .Sum(r => r.Seconds)).ToArray()))
            .ToArray();

        return Ok(new WatchSeriesDto(labels, series, rows.Sum(r => r.Seconds)));
    }

    [HttpGet("course/{courseId:guid}/students")]
    [RequiresPermission(Permission.ViewOwnAnalytics)]
    public async Task<IActionResult> Students(Guid courseId, CancellationToken ct)
    {
        var course = await db.Courses.FirstOrDefaultAsync(c => c.Id == courseId, ct);
        if (course is null) return NotFound(new ApiError("course_not_found", "That course does not exist."));
        if (course.CreatorId != User.UserId() && User.Role() != UserRole.Admin) return Forbid();

        var lessonTotal = await db.Lessons.CountAsync(l => l.CourseId == courseId, ct);
        var rows = await db.Enrollments
            .Where(e => e.CourseId == courseId)
            .Include(e => e.Student).Include(e => e.Progress)
            .ToListAsync(ct);

        return Ok(rows.Select(e => new
        {
            e.StudentId,
            Name = e.Student.FullName,
            e.Student.AvatarUrl,
            e.EnrolledAt,
            e.CompletedAt,
            LessonsCompleted = e.Progress.Count(p => p.Completed),
            LessonTotal = lessonTotal,
            PercentComplete = lessonTotal == 0 ? 0 : (int)Math.Round(e.Progress.Count(p => p.Completed) * 100.0 / lessonTotal)
        }).OrderByDescending(x => x.PercentComplete));
    }
}
