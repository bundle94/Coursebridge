using CourseBridge.Api.Auth;
using CourseBridge.Api.Configuration;
using CourseBridge.Api.Contracts;
using CourseBridge.Domain.Entities;
using CourseBridge.Domain.Enums;
using CourseBridge.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CourseBridge.Api.Controllers;

/// <summary>
/// The optional detail collected for analytics - where someone is, what they are here for,
/// what they want to learn.
///
/// None of it is needed to run the platform, which shapes the rules: the form can be
/// insisted upon, but only the three fields that genuinely feed the product are required,
/// and the rest can be left blank or answered "prefer not to say".
/// </summary>
[ApiController]
[Route("api/profile/details")]
[Authorize]
public class ProfileDetailsController(
    CourseBridgeDbContext db,
    PlatformSettings settings) : ControllerBase
{
    /// <summary>Everything the form needs: whether to ask, prior answers, and the option lists.</summary>
    [HttpGet]
    public async Task<ActionResult<ProfileDetailsFormDto>> Get(CancellationToken ct)
    {
        var userId = User.UserId();

        var user = await db.Users.AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => new { u.ProfileCompletedAt, u.ProfilePromptDismissedAt })
            .FirstOrDefaultAsync(ct);

        if (user is null) return Unauthorized();

        var dismissible = await settings.GetBoolAsync(SettingKeys.ExtraProfileDetailsDismissible, ct);

        // Administrators are never asked. Every answer here feeds course recommendations
        // and learner analytics, neither of which an administrator account takes part in,
        // so insisting would be collecting data with no use for it.
        var asksThisPerson = User.Role() != UserRole.Admin
                             && await settings.GetBoolAsync(SettingKeys.RequireExtraProfileDetails, ct)
                             && user.ProfileCompletedAt is null;

        // Someone who closed the prompt is left alone until the interval is up. Only when
        // closing is allowed at all - otherwise an old timestamp could suppress a prompt
        // the administrator has since made mandatory.
        var snoozed = false;
        if (asksThisPerson && dismissible && user.ProfilePromptDismissedAt is { } dismissedAt)
        {
            var hours = await settings.GetIntAsync(SettingKeys.ExtraProfileDetailsReaskHours, ct);
            snoozed = dismissedAt.AddHours(hours) > DateTimeOffset.UtcNow;
        }

        var required = asksThisPerson && !snoozed;

        var categories = await db.CourseCategories.AsNoTracking()
            .Where(c => c.IsActive)
            .OrderBy(c => c.Position).ThenBy(c => c.Name)
            .Select(c => new CategoryDto(c.Id, c.Name, c.Slug, c.Position, c.IsActive, 0))
            .ToListAsync(ct);

        return Ok(new ProfileDetailsFormDto(
            required,
            dismissible,
            await LoadAsync(userId, user.ProfileCompletedAt, ct),
            Countries.All.Select(c => new CountryDto(c.Code, c.Name)).ToArray(),
            categories));
    }

    /// <summary>
    /// Records that the prompt was closed without being answered, starting the re-ask
    /// interval. Ignored unless closing is actually allowed, so a crafted call cannot
    /// dismiss a prompt the administrator made mandatory.
    /// </summary>
    [HttpPost("dismiss")]
    public async Task<IActionResult> Dismiss(CancellationToken ct)
    {
        if (!await settings.GetBoolAsync(SettingKeys.ExtraProfileDetailsDismissible, ct))
            return NoContent();

        var userId = User.UserId();
        await db.Users
            .Where(u => u.Id == userId)
            .ExecuteUpdateAsync(u => u.SetProperty(x => x.ProfilePromptDismissedAt, DateTimeOffset.UtcNow), ct);

        return NoContent();
    }

    /// <summary>
    /// Saves the answers. Stamps ProfileCompletedAt, so the prompt stops asking even if
    /// most of the optional fields were left alone - being asked again after answering
    /// would teach people to distrust the form.
    /// </summary>
    [HttpPut]
    public async Task<ActionResult<ProfileDetailsDto>> Upsert(
        UpsertProfileDetailsRequest request, CancellationToken ct)
    {
        var userId = User.UserId();
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null) return Unauthorized();

        var country = request.CountryCode?.Trim().ToUpperInvariant();
        if (country is not null && !Countries.IsKnown(country))
            return BadRequest(new ApiError("unknown_country", "Pick a country from the list."));

        // The three the product actually uses. Everything else is genuinely optional, and
        // the form says so, so a caller omitting them is not an error.
        if (string.IsNullOrWhiteSpace(country))
            return BadRequest(new ApiError("country_required", "Tell us which country you are in."));

        if (request.PrimaryGoal is null)
            return BadRequest(new ApiError("goal_required", "Tell us what you are here for."));

        var wanted = request.CategoryIds.Distinct().ToList();
        if (wanted.Count == 0)
            return BadRequest(new ApiError("interests_required", "Pick at least one topic."));

        var known = await db.CourseCategories
            .Where(c => c.IsActive && wanted.Contains(c.Id))
            .Select(c => c.Id)
            .ToListAsync(ct);

        if (known.Count != wanted.Count)
            return BadRequest(new ApiError("unknown_category", "One of those topics no longer exists."));

        var details = await db.UserProfileDetails.FirstOrDefaultAsync(d => d.UserId == userId, ct);
        if (details is null)
        {
            details = new UserProfileDetails { UserId = userId };
            db.UserProfileDetails.Add(details);
        }

        details.CountryCode = country;
        details.City = Trimmed(request.City);
        details.PreferredLanguage = Trimmed(request.PreferredLanguage);
        details.AgeBand = request.AgeBand;
        details.Gender = request.Gender;
        // Only meaningful alongside the matching choice; otherwise it is a stray string.
        details.GenderSelfDescribed =
            request.Gender == Gender.SelfDescribed ? Trimmed(request.GenderSelfDescribed) : null;
        details.PrimaryGoal = request.PrimaryGoal;
        details.ExperienceLevel = request.ExperienceLevel;
        details.JobRole = Trimmed(request.JobRole);
        details.Industry = Trimmed(request.Industry);
        details.HeardAboutUs = request.HeardAboutUs;

        // Creator questions are not asked of students, so they are not stored for them.
        var isCreator = user.Role == UserRole.Creator;
        details.YearsTeaching = isCreator ? request.YearsTeaching : null;
        details.ExistingAudience = isCreator ? request.ExistingAudience : null;
        details.Motivation = isCreator ? request.Motivation : null;
        details.Organisation = isCreator ? Trimmed(request.Organisation) : null;

        details.UpdatedAt = DateTimeOffset.UtcNow;

        // Replace the interest set wholesale: editing is a new answer, not an addition.
        await db.UserInterests.Where(i => i.UserId == userId).ExecuteDeleteAsync(ct);
        foreach (var categoryId in known)
            db.UserInterests.Add(new UserInterest { UserId = userId, CategoryId = categoryId });

        user.ProfileCompletedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);

        return Ok(await LoadAsync(userId, user.ProfileCompletedAt, ct));
    }

    private async Task<ProfileDetailsDto> LoadAsync(
        Guid userId, DateTimeOffset? completedAt, CancellationToken ct)
    {
        var details = await db.UserProfileDetails.AsNoTracking()
            .FirstOrDefaultAsync(d => d.UserId == userId, ct);

        var interests = await db.UserInterests.AsNoTracking()
            .Where(i => i.UserId == userId)
            .Select(i => i.CategoryId)
            .ToListAsync(ct);

        return new ProfileDetailsDto(
            details?.CountryCode, details?.City, details?.PreferredLanguage,
            details?.AgeBand, details?.Gender, details?.GenderSelfDescribed,
            details?.PrimaryGoal, details?.ExperienceLevel, details?.JobRole,
            details?.Industry, details?.HeardAboutUs,
            details?.YearsTeaching, details?.ExistingAudience, details?.Motivation,
            details?.Organisation, interests, completedAt);
    }

    private static string? Trimmed(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
