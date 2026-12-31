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
[Route("api/live-classes")]
[Authorize]
public class LiveClassesController(
    CourseBridgeDbContext db,
    LiveClassAccess liveAccess,
    NotificationMailer mailer) : ControllerBase
{
    /// <summary>Ceiling on a repeating series, so one form submission cannot fill a year.</summary>
    private const int MaxOccurrences = 30;

    /// <summary>
    /// Every class on the platform that has not finished, whoever is hosting it.
    ///
    /// Deliberately separate from the caller-scoped list above rather than a flag on it.
    /// That one answers "what am I part of", which for an administrator is always nothing -
    /// they host no courses and cannot enrol. This answers "what is running right now",
    /// which is the oversight question, and is the only reason an admin opens this at all.
    /// </summary>
    [HttpGet("all")]
    [RequiresPermission(Permission.ViewPlatformAnalytics)]
    public async Task<ActionResult<IEnumerable<LiveClassDto>>> All(CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;

        // Same two-stage filter the caller-scoped list uses: narrow on start time in SQL,
        // then apply the exact end rule in memory, since it depends on a per-row duration.
        var earliestPossibleStart = now.AddHours(-24);

        var candidates = await db.LiveClasses
            .Include(c => c.Course).Include(c => c.Host)
            .Include(c => c.Participants).ThenInclude(p => p.User)
            .AsSplitQuery()
            .Where(c => c.Status != LiveClassStatus.Cancelled
                     && c.Status != LiveClassStatus.Ended
                     && c.ScheduledFor > earliestPossibleStart)
            .OrderBy(c => c.ScheduledFor)
            .ToListAsync(ct);

        return Ok(candidates
            .Where(c => !c.IsOver(now))
            .Select(c => c.ToDto(now))
            .ToArray());
    }

    /// <summary>
    /// Classes the caller can attend or is hosting that have not finished yet.
    ///
    /// A class is finished once its scheduled end has passed, whatever its stored status:
    /// a host who closed the tab instead of pressing "End" must not leave it showing as live.
    /// The sweeper converges the stored status in the background; this filter makes the list
    /// correct immediately.
    /// </summary>
    [HttpGet]
    public async Task<ActionResult<IEnumerable<LiveClassDto>>> Upcoming(CancellationToken ct)
    {
        var userId = User.UserId();
        var now = DateTimeOffset.UtcNow;

        // Narrow in SQL on the start time - no class runs longer than this - then apply the
        // exact end-time rule in memory, since it depends on a per-row duration column.
        var earliestPossibleStart = now.AddHours(-24);

        var enrolledCourseIds = await db.Enrollments
            .Where(e => e.StudentId == userId).Select(e => e.CourseId).ToListAsync(ct);

        var candidates = await db.LiveClasses
            .Include(c => c.Course).Include(c => c.Host)
            .Include(c => c.Participants).ThenInclude(p => p.User)
            .AsSplitQuery()
            .Where(c => c.Status != LiveClassStatus.Cancelled
                     && c.Status != LiveClassStatus.Ended
                     && c.ScheduledFor > earliestPossibleStart
                     && (c.HostId == userId || enrolledCourseIds.Contains(c.CourseId)))
            .OrderBy(c => c.ScheduledFor)
            .ToListAsync(ct);

        var live = candidates.Where(c => !c.IsOver(now)).ToArray();
        return Ok(live.Select(c => c.ToDto()).ToArray());
    }

    /// <summary>
    /// Every class the caller can attend or is hosting that starts inside a window, for the
    /// overview calendar.
    ///
    /// Unlike <see cref="Upcoming"/> this keeps classes that have already finished: a
    /// calendar that erased last week the moment it passed would be lying about what the
    /// month held. Cancelled ones are still dropped - they are not something that happened.
    ///
    /// The window is passed as instants rather than a year and month because the caller
    /// bins the results by their own time zone, and the first and last days of a month
    /// there are not the first and last days in UTC.
    /// </summary>
    [HttpGet("calendar")]
    public async Task<ActionResult<IEnumerable<LiveClassDto>>> Calendar(
        [FromQuery] DateTimeOffset from,
        [FromQuery] DateTimeOffset to,
        CancellationToken ct = default)
    {
        if (to <= from)
            return BadRequest(new ApiError("bad_window", "The window must end after it starts."));

        // One screen of a calendar. Anything wider is a different feature asking for a
        // different query, and an unbounded one is a way to pull the whole table.
        if (to - from > TimeSpan.FromDays(100))
            return BadRequest(new ApiError("window_too_wide", "Ask for at most about three months."));

        var userId = User.UserId();

        var enrolledCourseIds = await db.Enrollments
            .Where(e => e.StudentId == userId).Select(e => e.CourseId).ToListAsync(ct);

        var classes = await db.LiveClasses
            .Include(c => c.Course).Include(c => c.Host)
            .Include(c => c.Participants).ThenInclude(p => p.User)
            .AsSplitQuery()
            .Where(c => c.Status != LiveClassStatus.Cancelled
                     && c.ScheduledFor >= from && c.ScheduledFor < to
                     && (c.HostId == userId || enrolledCourseIds.Contains(c.CourseId)))
            .OrderBy(c => c.ScheduledFor)
            .ToListAsync(ct);

        var now = DateTimeOffset.UtcNow;
        return Ok(classes.Select(c => c.ToDto(now)).ToArray());
    }

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<LiveClassDto>> Get(Guid id, CancellationToken ct)
    {
        var liveClass = await liveAccess.LoadAsync(id, ct);
        if (liveClass is null) return NotFound(new ApiError("class_not_found", "That class does not exist."));

        var access = await liveAccess.CanAttendAsync(liveClass, User.UserId(), ct);
        if (!access.Allowed)
            return StatusCode(StatusCodes.Status403Forbidden, new ApiError(access.Code, access.Message));

        return Ok(liveClass.ToDto(DateTimeOffset.UtcNow));
    }

    /// <summary>
    /// The lobby roster: who is already in the room. Shown as avatar bubbles before joining.
    /// </summary>
    [HttpGet("{id:guid}/lobby")]
    public async Task<ActionResult<IEnumerable<ParticipantDto>>> Lobby(Guid id, CancellationToken ct)
    {
        var liveClass = await liveAccess.LoadAsync(id, ct);
        if (liveClass is null) return NotFound(new ApiError("class_not_found", "That class does not exist."));

        var access = await liveAccess.CanAttendAsync(liveClass, User.UserId(), ct);
        if (!access.Allowed)
            return StatusCode(StatusCodes.Status403Forbidden, new ApiError(access.Code, access.Message));

        return Ok(liveClass.Participants.Where(p => p.IsPresent).Select(p => p.ToDto()).ToArray());
    }

    [HttpPost]
    [RequiresPermission(Permission.HostLiveClass)]
    public async Task<ActionResult<LiveClassDto>> Schedule(ScheduleLiveClassRequest request, CancellationToken ct)
    {
        var userId = User.UserId();
        var course = await db.Courses.FirstOrDefaultAsync(c => c.Id == request.CourseId, ct);

        if (course is null) return NotFound(new ApiError("course_not_found", "That course does not exist."));
        if (course.CreatorId != userId && User.Role() != UserRole.Admin) return Forbid();

        // A repeating class is stored as one row per occurrence rather than a rule plus
        // exceptions: each date can then be cancelled, moved or ended on its own, and
        // every reader - the calendar, the room, attendance - keeps working unchanged.
        var dates = new[] { request.ScheduledFor }
            .Concat(request.RepeatDates ?? [])
            .Distinct()
            .OrderBy(date => date)
            .ToArray();

        if (dates.Length > MaxOccurrences)
            return BadRequest(new ApiError("too_many_dates",
                $"A repeating class can cover at most {MaxOccurrences} dates."));

        var scheduled = dates.Select(date => new LiveClass
        {
            CourseId = course.Id,
            HostId = userId,
            Title = request.Title.Trim(),
            Description = request.Description,
            ScheduledFor = date,
            DurationMinutes = request.DurationMinutes
        }).ToArray();

        db.LiveClasses.AddRange(scheduled);
        await db.SaveChangesAsync(ct);

        // Students will not see this unless they happen to open the course, so tell them.
        // One mail per student for the whole series, not one per date: a ten-week course
        // announced to thirty people is three hundred emails nobody asked for.
        var studentIds = await db.Enrollments
            .Where(e => e.CourseId == course.Id)
            .Select(e => e.StudentId)
            .ToListAsync(ct);

        var first = scheduled[0];
        foreach (var studentId in studentIds)
            await mailer.LiveClassScheduledAsync(studentId, course.Title, first.Title, first.ScheduledFor, ct);

        var created = await liveAccess.LoadAsync(first.Id, ct);
        return Ok(created!.ToDto());
    }

    [HttpPost("{id:guid}/start")]
    [RequiresPermission(Permission.HostLiveClass)]
    public async Task<IActionResult> Start(Guid id, CancellationToken ct)
    {
        var liveClass = await db.LiveClasses.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (liveClass is null) return NotFound(new ApiError("class_not_found", "That class does not exist."));
        if (liveClass.HostId != User.UserId() && User.Role() != UserRole.Admin) return Forbid();

        if (liveClass.IsOver(DateTimeOffset.UtcNow))
            return BadRequest(new ApiError("class_over", "That class's scheduled time has passed."));

        liveClass.Status = LiveClassStatus.Live;
        liveClass.StartedAt ??= DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpPost("{id:guid}/end")]
    [RequiresPermission(Permission.HostLiveClass)]
    public async Task<IActionResult> End(Guid id, CancellationToken ct)
    {
        var liveClass = await db.LiveClasses.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (liveClass is null) return NotFound(new ApiError("class_not_found", "That class does not exist."));
        if (liveClass.HostId != User.UserId() && User.Role() != UserRole.Admin) return Forbid();

        liveClass.Status = LiveClassStatus.Ended;
        liveClass.EndedAt = DateTimeOffset.UtcNow;
        await db.LiveClassParticipants.Where(p => p.LiveClassId == id)
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.IsPresent, false), ct);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }
}

/// <summary>Why a user may not attend a class. Drives both the HTTP body and the hub error.</summary>
public enum AttendanceDenial
{
    None = 0,
    UnknownUser,
    NotEnrolled,
    UpgradeRequired,
    ClassOver
}

public readonly record struct AttendanceResult(bool Allowed, AttendanceDenial Reason)
{
    public static AttendanceResult Ok => new(true, AttendanceDenial.None);
    public static AttendanceResult Deny(AttendanceDenial reason) => new(false, reason);

    public string Code => Reason switch
    {
        AttendanceDenial.NotEnrolled => "not_enrolled",
        AttendanceDenial.UpgradeRequired => "upgrade_required",
        AttendanceDenial.ClassOver => "class_over",
        _ => "forbidden",
    };

    public string Message => Reason switch
    {
        AttendanceDenial.NotEnrolled =>
            "This class is only open to students enrolled in the course.",
        AttendanceDenial.UpgradeRequired =>
            "Joining online classes is part of the Pro plan.",
        AttendanceDenial.ClassOver => "That class has ended.",
        _ => "You cannot join this class.",
    };
}

/// <summary>Attendance rules for live classes, shared with the SignalR hub.</summary>
public class LiveClassAccess(CourseBridgeDbContext db, Configuration.PermissionMatrix matrix)
{
    public Task<LiveClass?> LoadAsync(Guid id, CancellationToken ct = default) =>
        db.LiveClasses
            .Include(c => c.Course).Include(c => c.Host)
            .Include(c => c.Participants).ThenInclude(p => p.User)
            .AsSplitQuery()
            .FirstOrDefaultAsync(c => c.Id == id, ct);

    /// <summary>
    /// The single gate for class attendance, used by every entry point - the HTTP endpoints
    /// and the SignalR hub alike - so knowing the room's URL is never enough on its own.
    ///
    /// The host always gets in, and so does an admin. Everyone else must be enrolled in the
    /// course AND hold JoinLiveClass, which the Pro plan grants. Enrolment is checked first
    /// so a non-enrolled user is told the truth rather than being pushed to buy a plan that
    /// would not let them in either.
    /// </summary>
    public async Task<AttendanceResult> CanAttendAsync(
        LiveClass liveClass, Guid userId, CancellationToken ct = default)
    {
        if (liveClass.HostId == userId) return AttendanceResult.Ok;

        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null) return AttendanceResult.Deny(AttendanceDenial.UnknownUser);
        if (user.Role == UserRole.Admin) return AttendanceResult.Ok;

        var enrolled = await db.Enrollments
            .AnyAsync(e => e.CourseId == liveClass.CourseId && e.StudentId == userId, ct);

        if (!enrolled) return AttendanceResult.Deny(AttendanceDenial.NotEnrolled);

        var tier = await CurrentTierAsync(userId, ct);
        var granted = await matrix.ResolveAsync(user.Role, tier, ct);
        if (!granted.Contains(Permission.JoinLiveClass))
            return AttendanceResult.Deny(AttendanceDenial.UpgradeRequired);

        return AttendanceResult.Ok;
    }

    private async Task<SubscriptionTier> CurrentTierAsync(Guid userId, CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;
        var tiers = await db.Subscriptions
            .Where(s => s.UserId == userId && s.Status == SubscriptionStatus.Active
                     && (s.ExpiresAt == null || s.ExpiresAt > now))
            .Select(s => s.Tier).ToListAsync(ct);

        return tiers.Count == 0 ? SubscriptionTier.Free : tiers.Max();
    }
}
