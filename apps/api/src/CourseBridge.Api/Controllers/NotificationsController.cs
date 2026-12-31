using CourseBridge.Api.Auth;
using CourseBridge.Api.Contracts;
using CourseBridge.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CourseBridge.Api.Controllers;

[ApiController]
[Route("api/notifications")]
[Authorize]
public class NotificationsController(CourseBridgeDbContext db) : ControllerBase
{
    /// <summary>
    /// The caller's notifications, newest first, with the unread count alongside.
    ///
    /// One call rather than two: the bell needs the badge whether or not the menu is open,
    /// and a separate count endpoint would be a second round trip for a number already in
    /// the rows being fetched.
    /// </summary>
    [HttpGet]
    public async Task<ActionResult<NotificationListDto>> List(
        [FromQuery] int take = 10, [FromQuery] int skip = 0, CancellationToken ct = default)
    {
        var userId = User.UserId();
        take = Math.Clamp(take, 1, 50);
        skip = Math.Max(skip, 0);

        var query = db.Notifications.Where(n => n.UserId == userId);

        var total = await query.CountAsync(ct);
        var unread = await query.CountAsync(n => n.ReadAt == null, ct);

        var items = await query
            .OrderByDescending(n => n.CreatedAt)
            .Skip(skip)
            .Take(take)
            .Select(n => new NotificationDto(
                n.Id, n.Kind.ToString(), n.Title, n.Body,
                n.ActorName, n.ActorAvatarUrl, n.CourseId, n.CourseSlug,
                n.CreatedAt, n.ReadAt != null))
            .ToListAsync(ct);

        return Ok(new NotificationListDto(items, unread, total));
    }

    /// <summary>Marks everything read. The badge is a prompt, not a to-do list.</summary>
    [HttpPost("read-all")]
    public async Task<IActionResult> ReadAll(CancellationToken ct)
    {
        var userId = User.UserId();
        var now = DateTimeOffset.UtcNow;

        await db.Notifications
            .Where(n => n.UserId == userId && n.ReadAt == null)
            .ExecuteUpdateAsync(set => set.SetProperty(n => n.ReadAt, now), ct);

        return NoContent();
    }

    /// <summary>Marks one read, for when the reader opens it rather than dismissing the lot.</summary>
    [HttpPost("{id:guid}/read")]
    public async Task<IActionResult> Read(Guid id, CancellationToken ct)
    {
        var userId = User.UserId();
        var now = DateTimeOffset.UtcNow;

        var affected = await db.Notifications
            .Where(n => n.Id == id && n.UserId == userId && n.ReadAt == null)
            .ExecuteUpdateAsync(set => set.SetProperty(n => n.ReadAt, now), ct);

        // Already read, or not theirs - neither is worth an error to a reader who just
        // clicked a row.
        return NoContent();
    }
}
