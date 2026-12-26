using CourseBridge.Api.Auth;
using CourseBridge.Api.Contracts;
using CourseBridge.Domain.Entities;
using CourseBridge.Domain.Enums;
using CourseBridge.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CourseBridge.Api.Controllers;

/// <summary>
/// Booking and managing video adverts. Administrators only; serving them to viewers is
/// <see cref="PromosController"/>, which deliberately exposes none of this.
/// </summary>
[ApiController]
[Route("api/admin/adverts")]
[Authorize]
[RequiresPermission(Permission.ManageSubscriptions)]
public class AdvertsController(CourseBridgeDbContext db) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IEnumerable<AdvertDto>>> All(CancellationToken ct)
    {
        var rows = await db.Adverts.AsNoTracking()
            .OrderByDescending(a => a.CreatedAt)
            .ToListAsync(ct);

        var now = DateTimeOffset.UtcNow;
        return Ok(rows.Select(a => ToDto(a, now)).ToArray());
    }

    [HttpPost]
    public async Task<ActionResult<AdvertDto>> Create(UpsertAdvertRequest request, CancellationToken ct)
    {
        if (request.EndsAt <= request.StartsAt)
            return BadRequest(new ApiError("bad_window", "The end date must be after the start date."));

        var advert = new Advert
        {
            Title = request.Title.Trim(),
            Advertiser = request.Advertiser.Trim(),
            VideoUrl = request.VideoUrl,
            DurationSeconds = Math.Max(0, request.DurationSeconds),
            ClickThroughUrl = Blank(request.ClickThroughUrl),
            StartsAt = request.StartsAt,
            EndsAt = request.EndsAt,
            IsActive = request.IsActive,
            NotSkippable = request.NotSkippable,
            Priority = Math.Clamp(request.Priority, 1, 10),
            CreatedById = User.UserId(),
        };

        db.Adverts.Add(advert);
        await db.SaveChangesAsync(ct);
        return Ok(ToDto(advert, DateTimeOffset.UtcNow));
    }

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<AdvertDto>> Update(Guid id, UpsertAdvertRequest request, CancellationToken ct)
    {
        if (request.EndsAt <= request.StartsAt)
            return BadRequest(new ApiError("bad_window", "The end date must be after the start date."));

        var advert = await db.Adverts.FirstOrDefaultAsync(a => a.Id == id, ct);
        if (advert is null) return NotFound(new ApiError("advert_not_found", "No such advert."));

        advert.Title = request.Title.Trim();
        advert.Advertiser = request.Advertiser.Trim();
        advert.VideoUrl = request.VideoUrl;
        advert.DurationSeconds = Math.Max(0, request.DurationSeconds);
        advert.ClickThroughUrl = Blank(request.ClickThroughUrl);
        advert.StartsAt = request.StartsAt;
        advert.EndsAt = request.EndsAt;
        advert.IsActive = request.IsActive;
        advert.NotSkippable = request.NotSkippable;
        advert.Priority = Math.Clamp(request.Priority, 1, 10);

        await db.SaveChangesAsync(ct);
        return Ok(ToDto(advert, DateTimeOffset.UtcNow));
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Remove(Guid id, CancellationToken ct)
    {
        await db.Adverts.Where(a => a.Id == id).ExecuteDeleteAsync(ct);
        return NoContent();
    }

    /// <summary>
    /// Every published course, with whether it is hand-picked for the promo slot and how
    /// that slot has performed for it.
    /// </summary>
    [HttpGet("/api/admin/course-promos")]
    public async Task<ActionResult<IEnumerable<PromotedCourseDto>>> CoursePromos(CancellationToken ct)
    {
        var rows = await db.Courses.AsNoTracking()
            .Where(c => c.IsPublished)
            .Include(c => c.Creator)
            .OrderByDescending(c => c.IsPromoted)
            .ThenByDescending(c => c.PromoImpressions)
            .ThenBy(c => c.Title)
            .ToListAsync(ct);

        return Ok(rows.Select(c => new PromotedCourseDto(
            c.Id, c.Title, c.Category, c.Creator.FullName,
            c.IsPromoted, c.PromoImpressions, c.PromoClicks)).ToArray());
    }

    [HttpPost("/api/admin/course-promos/{courseId:guid}")]
    public async Task<IActionResult> SetPromoted(
        Guid courseId, [FromBody] bool promoted, CancellationToken ct)
    {
        var changed = await db.Courses.Where(c => c.Id == courseId)
            .ExecuteUpdateAsync(s => s.SetProperty(c => c.IsPromoted, promoted), ct);

        return changed == 0
            ? NotFound(new ApiError("course_not_found", "That course does not exist."))
            : NoContent();
    }

    private static string? Blank(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    internal static AdvertDto ToDto(Advert a, DateTimeOffset now) =>
        new(a.Id, a.Title, a.Advertiser, a.VideoUrl, a.DurationSeconds, a.ClickThroughUrl,
            a.StartsAt, a.EndsAt, a.IsActive, a.NotSkippable, a.Priority,
            !a.IsActive ? "Off"
                : a.StartsAt > now ? "Scheduled"
                : a.EndsAt <= now ? "Ended"
                : "Live",
            a.Impressions, a.Clicks, a.CreatedAt);
}
