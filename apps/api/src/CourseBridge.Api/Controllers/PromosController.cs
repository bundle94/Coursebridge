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

/// <summary>
/// Course promos - the platform advertising its own catalogue between lessons.
///
/// Deliberately not an ad network. What gets promoted is another course here, chosen by
/// the same recommender that powers "New for you", so the worst case is a suggestion the
/// student finds irrelevant rather than a tracker following them around.
/// </summary>
[ApiController]
[Route("api/promos")]
[Authorize]
public class PromosController(CourseBridgeDbContext db, PlatformSettings settings) : ControllerBase
{
    /// <summary>
    /// The promo to show around a given lesson, or 204 when there is nothing to show.
    ///
    /// The server decides everything - whether this viewer sees promos at all, whether
    /// this lesson is one of the promoted positions, and which course. A client that
    /// simply ignored the answer could skip the promo, but it cannot manufacture one or
    /// show a course the student is already enrolled in.
    /// </summary>
    [HttpGet("next")]
    public async Task<ActionResult<AdBreakDto>> Next(
        [FromQuery] Guid courseId,
        [FromQuery] Guid lessonId,
        CancellationToken ct = default)
    {
        // Paying for the platform is the thing that turns promos off. Creators and
        // administrators are not the audience for them either.
        if (User.Role() != UserRole.Student || User.Tier() != SubscriptionTier.Free)
            return NoContent();

        if (!await settings.GetBoolAsync(SettingKeys.PromosEnabled, ct))
            return NoContent();

        var lesson = await db.Lessons.AsNoTracking()
            .Where(l => l.Id == lessonId && l.CourseId == courseId)
            .Select(l => new { l.Position })
            .FirstOrDefaultAsync(ct);

        if (lesson is null) return NoContent();

        // Keyed off the lesson's position rather than a counter, so the same lessons carry
        // a promo every time through the course. A rolling counter would move the breaks
        // around on a re-watch, which reads as the app being erratic.
        var every = Math.Max(1, await settings.GetIntAsync(SettingKeys.PromoEveryNLessons, ct));
        if (lesson.Position % every != 0) return NoContent();

        // A booked advert outranks a course promo: someone is paying for the slot, and
        // the catalogue promo is the house filling unsold inventory.
        var now = DateTimeOffset.UtcNow;
        var live = await db.Adverts
            .Where(a => a.IsActive && a.StartsAt <= now && a.EndsAt > now)
            .ToListAsync(ct);

        // Weighted random among everything booked for right now.
        //
        // Random rather than fewest-impressions-first: that is fairer over a long run but
        // behaves badly the moment a booking is added mid-flight, because an advert on
        // zero takes every slot until it draws level - days of one advertiser on an
        // established campaign. Weighting keeps that property while letting a booking buy
        // a bigger share: priority 3 is drawn three times as often as priority 1.
        var advert = PickWeighted(live);

        var skipAfter = Math.Max(0, await settings.GetIntAsync(SettingKeys.PromoSkipSeconds, ct));

        if (advert is not null)
        {
            // Counted here rather than on a client callback: a viewer who navigates away
            // mid-roll still saw it, and a client-reported count is a client-editable one.
            await db.Adverts.Where(a => a.Id == advert.Id)
                .ExecuteUpdateAsync(s => s.SetProperty(a => a.Impressions, a => a.Impressions + 1), ct);

            return Ok(new AdBreakDto(
                new AdvertPlaybackDto(advert.Id, advert.Advertiser, advert.VideoUrl,
                    advert.DurationSeconds, advert.ClickThroughUrl, skipAfter,
                    advert.NotSkippable),
                null));
        }

        var userId = User.UserId();

        var interests = await db.UserInterests
            .Where(i => i.UserId == userId).Select(i => i.Category.Name).ToListAsync(ct);

        var mine = await db.Enrollments
            .Where(e => e.StudentId == userId)
            .Select(e => new { e.CourseId, e.Course.Category })
            .ToListAsync(ct);

        var enrolledIds = mine.Select(m => m.CourseId).ToList();

        var candidates = await db.Courses
            .Include(c => c.Creator).Include(c => c.Lessons)
            .Include(c => c.Enrollments).Include(c => c.Reviews)
            .AsSplitQuery()
            .Where(c => c.IsPublished
                     && c.Id != courseId
                     && !enrolledIds.Contains(c.Id)
                     && c.CreatorId != userId)
            .ToListAsync(ct);

        // Hand-picked courses come first. Only when nobody has curated anything does the
        // recommender choose - so the slot works out of the box and improves if used.
        var curated = candidates.Where(c => c.IsPromoted).ToList();

        Course? course;
        string reason;

        if (curated.Count > 0)
        {
            course = curated[Random.Shared.Next(curated.Count)];
            reason = "Picked for you";
        }
        else
        {
            var ranked = Recommender.RankCourses(
                candidates,
                interests,
                mine.Select(m => m.Category).Distinct().ToList(),
                viewing: null,
                take: 1);

            if (ranked.Count == 0) return NoContent();
            (course, reason) = ranked[0];
        }

        // Counted on serve, like an advert's, so course promos can be judged the same way.
        await db.Courses.Where(c => c.Id == course.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(c => c.PromoImpressions, c => c.PromoImpressions + 1), ct);

        return Ok(new AdBreakDto(null, new PromoDto(course.ToListItem(), reason, skipAfter)));
    }

    /// <summary>
    /// One advert from the pool, chosen with probability proportional to its priority.
    /// </summary>
    private static Advert? PickWeighted(IReadOnlyList<Advert> pool)
    {
        if (pool.Count == 0) return null;

        var total = pool.Sum(a => Math.Max(1, a.Priority));
        var roll = Random.Shared.Next(total);

        foreach (var candidate in pool)
        {
            roll -= Math.Max(1, candidate.Priority);
            if (roll < 0) return candidate;
        }

        return pool[^1];
    }

    /// <summary>
    /// Records that a viewer followed an advert's link. Separate from the impression,
    /// which the server counts when it serves the slot.
    /// </summary>
    [HttpPost("adverts/{id:guid}/click")]
    public async Task<IActionResult> Click(Guid id, CancellationToken ct)
    {
        await db.Adverts.Where(a => a.Id == id)
            .ExecuteUpdateAsync(s => s.SetProperty(a => a.Clicks, a => a.Clicks + 1), ct);
        return NoContent();
    }

    /// <summary>The same, for a course promo - someone opened the course it suggested.</summary>
    [HttpPost("courses/{id:guid}/click")]
    public async Task<IActionResult> CoursePromoClick(Guid id, CancellationToken ct)
    {
        await db.Courses.Where(c => c.Id == id)
            .ExecuteUpdateAsync(s => s.SetProperty(c => c.PromoClicks, c => c.PromoClicks + 1), ct);
        return NoContent();
    }
}
