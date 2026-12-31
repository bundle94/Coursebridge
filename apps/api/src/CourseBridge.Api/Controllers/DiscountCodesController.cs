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
/// Discount codes, managed by whoever runs the platform.
///
/// Deliberately not open to creators: a code is money off the platform's take as well as
/// theirs, and one mistyped percentage on a popular course is an expensive afternoon.
/// </summary>
[ApiController]
[Route("api/admin/discount-codes")]
[Authorize]
public class DiscountCodesController(CourseBridgeDbContext db) : ControllerBase
{
    [HttpGet]
    [RequiresPermission(Permission.ManageSubscriptions)]
    public async Task<ActionResult<IEnumerable<DiscountCodeDto>>> List(CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;
        var rows = await db.DiscountCodes.AsNoTracking()
            .Include(c => c.Course)
            .OrderByDescending(c => c.CreatedAt)
            .ToListAsync(ct);

        return Ok(rows.Select(c => ToDto(c, now)).ToArray());
    }

    [HttpPost]
    [RequiresPermission(Permission.ManageSubscriptions)]
    public async Task<ActionResult<DiscountCodeDto>> Create(
        UpsertDiscountCodeRequest request, CancellationToken ct)
    {
        var code = Normalise(request.Code);
        if (code.Length == 0) return BadRequest(new ApiError("code_required", "A code needs some text."));

        if (await db.DiscountCodes.AnyAsync(c => c.Code == code, ct))
            return BadRequest(new ApiError("code_taken", $"{code} is already in use."));

        if (request.Kind == DiscountKind.Percentage && request.Value > 100)
            return BadRequest(new ApiError("bad_percentage", "A percentage cannot be above 100."));

        var row = new DiscountCode
        {
            Code = code,
            Label = request.Label.Trim(),
            Kind = request.Kind,
            Value = request.Value,
            CourseId = request.CourseId,
            StartsAt = request.StartsAt,
            EndsAt = request.EndsAt,
            MaxRedemptions = request.MaxRedemptions,
            IsActive = request.IsActive,
        };

        db.DiscountCodes.Add(row);
        await db.SaveChangesAsync(ct);

        return Ok(ToDto(row, DateTimeOffset.UtcNow));
    }

    [HttpPut("{id:guid}")]
    [RequiresPermission(Permission.ManageSubscriptions)]
    public async Task<ActionResult<DiscountCodeDto>> Update(
        Guid id, UpsertDiscountCodeRequest request, CancellationToken ct)
    {
        var row = await db.DiscountCodes.Include(c => c.Course).FirstOrDefaultAsync(c => c.Id == id, ct);
        if (row is null) return NotFound(new ApiError("code_not_found", "That code does not exist."));

        var code = Normalise(request.Code);
        if (await db.DiscountCodes.AnyAsync(c => c.Code == code && c.Id != id, ct))
            return BadRequest(new ApiError("code_taken", $"{code} is already in use."));

        if (request.Kind == DiscountKind.Percentage && request.Value > 100)
            return BadRequest(new ApiError("bad_percentage", "A percentage cannot be above 100."));

        row.Code = code;
        row.Label = request.Label.Trim();
        row.Kind = request.Kind;
        row.Value = request.Value;
        row.CourseId = request.CourseId;
        row.StartsAt = request.StartsAt;
        row.EndsAt = request.EndsAt;
        row.MaxRedemptions = request.MaxRedemptions;
        row.IsActive = request.IsActive;

        await db.SaveChangesAsync(ct);
        return Ok(ToDto(row, DateTimeOffset.UtcNow));
    }

    /// <summary>
    /// Deletes the code. Enrolments that used it keep the text and the amount on their
    /// own row, so the history of what someone paid survives this.
    /// </summary>
    [HttpDelete("{id:guid}")]
    [RequiresPermission(Permission.ManageSubscriptions)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await db.DiscountCodes.Where(c => c.Id == id).ExecuteDeleteAsync(ct);
        return NoContent();
    }

    private static string Normalise(string code) =>
        new(code.Trim().ToUpperInvariant().Where(ch => !char.IsWhiteSpace(ch)).ToArray());

    private static DiscountCodeDto ToDto(DiscountCode c, DateTimeOffset now) =>
        new(c.Id, c.Code, c.Label, c.Kind, c.Value, c.CourseId, c.Course?.Title,
            c.StartsAt, c.EndsAt, c.MaxRedemptions, c.Redemptions, c.IsActive, c.IsLive(now));
}
