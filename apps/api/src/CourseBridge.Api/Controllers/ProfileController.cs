using CourseBridge.Api.Auth;
using CourseBridge.Api.Contracts;
using CourseBridge.Api.Services;
using CourseBridge.Domain.Enums;
using CourseBridge.Infrastructure.Persistence;
using CourseBridge.Infrastructure.Security;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CourseBridge.Api.Controllers;

[ApiController]
[Route("api/profile")]
[Authorize]
public class ProfileController(
    CourseBridgeDbContext db,
    AccessService access,
    IPasswordHasher hasher,
    PreferenceService preferences,
    ILogger<ProfileController> logger) : ControllerBase
{
    [HttpPut]
    public async Task<ActionResult<UserProfileDto>> Update(UpdateProfileRequest request, CancellationToken ct)
    {
        var user = await db.Users.FindAsync([User.UserId()], ct);
        if (user is null) return Unauthorized();

        if (!string.IsNullOrWhiteSpace(request.FirstName)) user.FirstName = request.FirstName.Trim();
        if (!string.IsNullOrWhiteSpace(request.LastName)) user.LastName = request.LastName.Trim();
        if (request.PhoneNumber is not null) user.PhoneNumber = request.PhoneNumber.Trim();
        if (request.Headline is not null) user.Headline = request.Headline;
        if (request.Bio is not null) user.Bio = request.Bio;
        if (request.AvatarUrl is not null) user.AvatarUrl = request.AvatarUrl;

        await db.SaveChangesAsync(ct);

        var (tier, permissions) = await access.ResolveAsync(user, ct);
        return Ok(user.ToProfile(tier, permissions));
    }

    /// <summary>
    /// What the caller stands to affect by deactivating. Shown in the confirmation dialog so
    /// the decision is made with the consequences visible.
    /// </summary>
    [HttpGet("deactivate/impact")]
    public async Task<ActionResult<DeactivationImpactDto>> DeactivationImpact(CancellationToken ct)
    {
        var userId = User.UserId();

        var publishedCourses = await db.Courses.CountAsync(c => c.CreatorId == userId && c.IsPublished, ct);
        var enrolledStudents = await db.Enrollments
            .CountAsync(e => e.Course.CreatorId == userId, ct);
        var activeEnrollments = await db.Enrollments
            .CountAsync(e => e.StudentId == userId && e.CompletedAt == null, ct);

        return Ok(new DeactivationImpactDto(
            publishedCourses, enrolledStudents, activeEnrollments, await IsLastAdminAsync(userId, ct)));
    }

    /// <summary>
    /// Deactivates the caller's own account: sign-in is refused and every session is revoked.
    ///
    /// This is deactivation, not deletion - nothing is erased, and an administrator can
    /// re-enable the account. The password is re-entered so an unattended session cannot be
    /// used to disable somebody's account.
    /// </summary>
    [HttpPost("deactivate")]
    public async Task<IActionResult> Deactivate(DeactivateAccountRequest request, CancellationToken ct)
    {
        var userId = User.UserId();
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null) return Unauthorized();

        if (!hasher.Verify(request.Password, user.PasswordHash))
            return BadRequest(new ApiError("password_incorrect", "That password is not correct."));

        // Refuse to leave the platform with no one able to administer it.
        if (await IsLastAdminAsync(userId, ct))
            return BadRequest(new ApiError("last_admin",
                "You are the only active administrator. Promote another admin before deactivating."));

        user.IsActive = false;

        // Revoke every session, so existing refresh tokens cannot mint new access tokens.
        await db.RefreshTokens
            .Where(t => t.UserId == userId && t.RevokedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAt, DateTimeOffset.UtcNow), ct);

        // Take their courses out of the catalogue: nobody should be able to buy a course
        // whose creator can no longer answer them. Students already enrolled keep access -
        // unpublishing stops new enrolments, it does not revoke existing ones.
        var unpublished = await db.Courses
            .Where(c => c.CreatorId == userId && c.IsPublished)
            .ExecuteUpdateAsync(s => s.SetProperty(c => c.IsPublished, false), ct);

        // Likewise, cancel classes they were due to host, so nobody waits for one that
        // cannot happen. Classes already finished are left alone as history.
        var now = DateTimeOffset.UtcNow;
        var cancelled = await db.LiveClasses
            .Where(c => c.HostId == userId
                     && (c.Status == LiveClassStatus.Scheduled || c.Status == LiveClassStatus.Live))
            .ExecuteUpdateAsync(s => s
                .SetProperty(c => c.Status, LiveClassStatus.Cancelled)
                .SetProperty(c => c.EndedAt, now), ct);

        await db.SaveChangesAsync(ct);
        Response.Cookies.Delete(AuthCookies.Refresh, AuthCookies.ClearOptions());

        logger.LogInformation(
            "Account {UserId} deactivated by its owner: {Unpublished} course(s) unpublished, {Cancelled} class(es) cancelled",
            userId, unpublished, cancelled);
        return NoContent();
    }

    private async Task<bool> IsLastAdminAsync(Guid userId, CancellationToken ct)
    {
        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user?.Role != UserRole.Admin) return false;

        var otherActiveAdmins = await db.Users
            .CountAsync(u => u.Role == UserRole.Admin && u.IsActive && u.Id != userId, ct);

        return otherActiveAdmins == 0;
    }

    // ------------------------------------------------------------------
    // Preferences
    // ------------------------------------------------------------------

    [HttpGet("preferences")]
    public async Task<ActionResult<UserPreferencesDto>> GetPreferences(CancellationToken ct) =>
        Ok(PreferenceService.ToDto(await preferences.ForAsync(User.UserId(), ct)));

    [HttpPut("preferences")]
    public async Task<ActionResult<UserPreferencesDto>> UpdatePreferences(
        UserPreferencesDto request, CancellationToken ct)
    {
        var p = await preferences.ForAsync(User.UserId(), ct);

        // An unknown zone would silently break every date the user sees.
        if (!string.IsNullOrWhiteSpace(request.TimeZoneId))
        {
            if (!TimeZoneInfo.TryFindSystemTimeZoneById(request.TimeZoneId, out _))
                return BadRequest(new ApiError("unknown_timezone", "That time zone is not recognised."));

            p.TimeZoneId = request.TimeZoneId;
        }

        p.ReviewVisibility = request.ReviewVisibility;
        p.ShowProfilePublicly = request.ShowProfilePublicly;
        p.AvailableForMessages = request.AvailableForMessages;
        p.NotifyDesktopCalls = request.NotifyDesktopCalls;
        p.EmailOnNewMessage = request.EmailOnNewMessage;
        p.EmailOnCourseDecision = request.EmailOnCourseDecision;
        p.EmailOnNewCourseReview = request.EmailOnNewCourseReview;
        p.EmailOnLiveClassScheduled = request.EmailOnLiveClassScheduled;
        p.PlaybackSpeed = Math.Clamp(request.PlaybackSpeed, 0.5m, 2.0m);
        p.AutoplayNextLesson = request.AutoplayNextLesson;
        p.SoundOnNewMessage = request.SoundOnNewMessage;
        p.UpdatedAt = DateTimeOffset.UtcNow;

        await db.SaveChangesAsync(ct);
        return Ok(PreferenceService.ToDto(p));
    }
}
