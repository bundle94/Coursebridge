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
/// Flagging something that is already live.
///
/// Course review catches a problem before publication; nothing watched what happened after.
/// A course that turns abusive once approved, a defamatory review, a creator using chat to
/// harass - none of those had a route to an administrator except someone stumbling on them.
/// </summary>
[ApiController]
[Route("api/reports")]
[Authorize]
public class ReportsController(CourseBridgeDbContext db, ILogger<ReportsController> logger) : ControllerBase
{
    /// <summary>Files a report. Anyone signed in may report anything they can see.</summary>
    [HttpPost]
    public async Task<IActionResult> Create(CreateReportRequest request, CancellationToken ct)
    {
        var userId = User.UserId();

        var label = await DescribeAsync(request.Target, request.TargetId, ct);
        if (label is null)
            return NotFound(new ApiError("target_not_found", "That no longer exists."));

        if (request.Target == ReportTarget.User && request.TargetId == userId)
            return BadRequest(new ApiError("self_report", "You cannot report yourself."));

        // The unique index would catch this, but a 409 with an explanation beats a 500.
        var already = await db.Reports.AnyAsync(
            r => r.ReporterId == userId && r.Target == request.Target && r.TargetId == request.TargetId, ct);

        if (already)
            return Conflict(new ApiError("already_reported", "You have already reported this."));

        db.Reports.Add(new Report
        {
            ReporterId = userId,
            Target = request.Target,
            TargetId = request.TargetId,
            TargetLabel = label,
            Reason = request.Reason,
            Details = string.IsNullOrWhiteSpace(request.Details) ? null : request.Details.Trim(),
        });

        await db.SaveChangesAsync(ct);
        logger.LogInformation("Report filed on {Target} {TargetId}", request.Target, request.TargetId);

        return NoContent();
    }

    /// <summary>
    /// A readable name for the thing being reported, captured now because the usual outcome
    /// of a report is that the thing stops existing.
    /// </summary>
    private async Task<string?> DescribeAsync(ReportTarget target, Guid id, CancellationToken ct) => target switch
    {
        ReportTarget.Course => await db.Courses.Where(c => c.Id == id)
            .Select(c => c.Title).FirstOrDefaultAsync(ct),

        ReportTarget.Review => await db.CourseReviews.Where(r => r.Id == id)
            .Select(r => $"{r.Student.FirstName} {r.Student.LastName} on “{r.Course.Title}”")
            .FirstOrDefaultAsync(ct),

        ReportTarget.Message => await db.ChatMessages.Where(m => m.Id == id)
            .Select(m => $"Message from {m.Sender.FirstName} {m.Sender.LastName}")
            .FirstOrDefaultAsync(ct),

        ReportTarget.User => await db.Users.Where(u => u.Id == id)
            .Select(u => $"{u.FirstName} {u.LastName}").FirstOrDefaultAsync(ct),

        _ => null,
    };
}
