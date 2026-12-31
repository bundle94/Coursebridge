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
/// A student's private notes against moments in a lesson.
///
/// Private in the strict sense: every query is filtered by the caller's own id, so there
/// is no shape of request - not even from the course's creator - that returns somebody
/// else's notes. The creator sees aggregate progress, never what a student wrote down.
/// </summary>
[ApiController]
[Route("api/lessons/{lessonId:guid}/notes")]
[Authorize]
public class LessonNotesController(CourseBridgeDbContext db) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IEnumerable<LessonNoteDto>>> Mine(Guid lessonId, CancellationToken ct)
    {
        var userId = User.UserId();
        if (!await CanSeeLessonAsync(lessonId, userId, ct)) return Forbid();

        var notes = await db.LessonNotes.AsNoTracking()
            .Where(n => n.LessonId == lessonId && n.UserId == userId)
            .OrderBy(n => n.Seconds).ThenBy(n => n.CreatedAt)
            .Select(n => new LessonNoteDto(n.Id, n.Seconds, n.Body, n.CreatedAt, n.UpdatedAt))
            .ToListAsync(ct);

        return Ok(notes);
    }

    [HttpPost]
    public async Task<ActionResult<LessonNoteDto>> Create(
        Guid lessonId, UpsertLessonNoteRequest request, CancellationToken ct)
    {
        var userId = User.UserId();
        if (!await CanSeeLessonAsync(lessonId, userId, ct)) return Forbid();

        var note = new LessonNote
        {
            UserId = userId,
            LessonId = lessonId,
            Seconds = Math.Max(0, request.Seconds),
            Body = request.Body.Trim(),
        };

        db.LessonNotes.Add(note);
        await db.SaveChangesAsync(ct);

        return Ok(new LessonNoteDto(note.Id, note.Seconds, note.Body, note.CreatedAt, note.UpdatedAt));
    }

    [HttpPut("{noteId:guid}")]
    public async Task<ActionResult<LessonNoteDto>> Update(
        Guid lessonId, Guid noteId, UpsertLessonNoteRequest request, CancellationToken ct)
    {
        var userId = User.UserId();
        var note = await db.LessonNotes
            .FirstOrDefaultAsync(n => n.Id == noteId && n.LessonId == lessonId && n.UserId == userId, ct);

        if (note is null) return NotFound(new ApiError("note_not_found", "That note does not exist."));

        note.Body = request.Body.Trim();
        note.Seconds = Math.Max(0, request.Seconds);
        note.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);

        return Ok(new LessonNoteDto(note.Id, note.Seconds, note.Body, note.CreatedAt, note.UpdatedAt));
    }

    [HttpDelete("{noteId:guid}")]
    public async Task<IActionResult> Delete(Guid lessonId, Guid noteId, CancellationToken ct)
    {
        var userId = User.UserId();
        await db.LessonNotes
            .Where(n => n.Id == noteId && n.LessonId == lessonId && n.UserId == userId)
            .ExecuteDeleteAsync(ct);

        return NoContent();
    }

    /// <summary>
    /// Enrolled, or responsible for the course. A note is pinned to a timestamp in a
    /// lesson, so someone who cannot open the lesson has no business writing against it.
    /// </summary>
    private async Task<bool> CanSeeLessonAsync(Guid lessonId, Guid userId, CancellationToken ct)
    {
        var lesson = await db.Lessons.AsNoTracking()
            .Where(l => l.Id == lessonId)
            .Select(l => new { l.CourseId, l.Course.CreatorId })
            .FirstOrDefaultAsync(ct);

        if (lesson is null) return false;
        if (lesson.CreatorId == userId || User.Role() == UserRole.Admin) return true;

        return await db.Enrollments.AnyAsync(e => e.CourseId == lesson.CourseId && e.StudentId == userId, ct);
    }
}
