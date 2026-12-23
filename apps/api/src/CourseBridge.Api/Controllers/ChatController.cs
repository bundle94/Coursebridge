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
[Route("api/chat")]
[Authorize]
public class ChatController(CourseBridgeDbContext db, ChatAccess chatAccess) : ControllerBase
{
    /// <summary>Threads the caller takes part in, newest activity first.</summary>
    [HttpGet("threads")]
    public async Task<ActionResult<IEnumerable<ChatThreadDto>>> Threads(CancellationToken ct)
    {
        var userId = User.UserId();

        // Courses whose group channel the caller belongs to: enrolled on, or authored.
        var myCourseIds = await db.Enrollments.Where(e => e.StudentId == userId)
            .Select(e => e.CourseId)
            .Union(db.Courses.Where(c => c.CreatorId == userId).Select(c => c.Id))
            .ToListAsync(ct);

        var threads = await db.ChatThreads
            .Where(t =>
                (t.Kind == ChatThreadKind.Direct
                    && (t.ParticipantAId == userId || t.ParticipantBId == userId)
                    // An empty thread is only real to the person who opened it. Without this
                    // the recipient sees a conversation appear the moment someone looks them up.
                    && (t.Messages.Any() || t.CreatedById == userId))
                || (t.Kind == ChatThreadKind.CourseGroup
                    && t.CourseId != null && myCourseIds.Contains(t.CourseId.Value)))
            .Include(t => t.ParticipantA).Include(t => t.ParticipantB).Include(t => t.Course)
            .Include(t => t.Messages)
            .AsSplitQuery()
            .OrderByDescending(t => t.LastMessageAt)
            .ToListAsync(ct);

        var blocked = await db.UserBlocks.Where(b => b.BlockerId == userId)
            .Select(b => b.BlockedId).ToListAsync(ct);

        var reads = await db.ChatReads.Where(r => r.UserId == userId)
            .ToDictionaryAsync(r => r.ThreadId, r => r.LastReadAt, ct);

        // One count per course that has a group in the list, rather than per thread.
        var groupCourseIds = threads
            .Where(t => t.Kind == ChatThreadKind.CourseGroup && t.CourseId != null)
            .Select(t => t.CourseId!.Value).ToList();

        var memberCounts = groupCourseIds.Count == 0
            ? new Dictionary<Guid, int>()
            : await db.Enrollments.Where(e => groupCourseIds.Contains(e.CourseId))
                .GroupBy(e => e.CourseId)
                .Select(g => new { CourseId = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.CourseId, x => x.Count, ct);

        return Ok(threads.Select(t => t.ToThreadDto(
            userId,
            // Plus the creator, who is in the channel but not enrolled in their own course.
            t.CourseId is { } cid ? memberCounts.GetValueOrDefault(cid) + 1 : 0,
            t.Kind == ChatThreadKind.Direct && blocked.Contains(t.CounterpartOf(userId)),
            reads.TryGetValue(t.Id, out var at) ? at : null)).ToArray());
    }

    /// <summary>
    /// Opens (or reuses) the thread between a student and the creator of a course they are
    /// enrolled in. Both sides need the chat permission, which Pro unlocks.
    /// </summary>
    [HttpPost("threads")]
    public async Task<ActionResult<ChatThreadDto>> OpenThread(OpenThreadRequest request, CancellationToken ct)
    {
        var userId = User.UserId();
        var role = User.Role();

        var required = role == UserRole.Student
            ? Permission.ChatWithEnrolledCreator
            : Permission.ChatWithEnrolledStudents;

        if (!User.Has(required))
            return StatusCode(StatusCodes.Status402PaymentRequired,
                new ApiError("upgrade_required", "Live chat is part of the Pro plan."));

        var course = await db.Courses.FirstOrDefaultAsync(c => c.Id == request.CourseId, ct);
        if (course is null) return NotFound(new ApiError("course_not_found", "That course does not exist."));

        if (role != UserRole.Student)
            return BadRequest(new ApiError("student_initiated", "Threads are opened from the student side."));

        var enrolled = await db.Enrollments.AnyAsync(e => e.CourseId == course.Id && e.StudentId == userId, ct);
        if (!enrolled) return Forbid();

        // A creator can close their inbox in Settings. Respect it before opening a thread,
        // so a student does not send into a void.
        var open = await db.UserPreferences
            .Where(p => p.UserId == course.CreatorId)
            .Select(p => (bool?)p.AvailableForMessages)
            .FirstOrDefaultAsync(ct) ?? true;

        if (!open)
            return StatusCode(StatusCodes.Status403Forbidden,
                new ApiError("messages_closed", "This creator is not taking direct messages right now."));

        var thread = await GetOrCreateAsync(userId, course.CreatorId, course.Id, ct);
        return Ok(thread.ToThreadDto(userId));
    }

    /// <summary>
    /// People the caller may start a conversation with, for the search box in Messages.
    ///
    /// Admins reach everyone. A creator on Pro reaches the students enrolled in their own
    /// courses - and nobody else, so this is not a directory of the whole platform. Students
    /// still reach creators through a course rather than by searching.
    /// </summary>
    [HttpGet("directory")]
    [Authorize]
    public async Task<ActionResult<IEnumerable<DirectoryEntryDto>>> Directory(
        [FromQuery] string? q, [FromQuery] int take = 8, CancellationToken ct = default)
    {
        var userId = User.UserId();
        take = Math.Clamp(take, 1, 25);

        var scope = DirectoryScopeFor();
        if (scope == DirectoryScope.None)
        {
            return User.Role() == UserRole.Creator
                ? StatusCode(StatusCodes.Status402PaymentRequired,
                    new ApiError("upgrade_required", "Messaging your students is part of the Pro plan."))
                : StatusCode(StatusCodes.Status403Forbidden,
                    new ApiError("forbidden", "Open a course you are enrolled in to message its creator."));
        }

        var query = db.Users.Where(u => u.Id != userId && u.IsActive);

        if (scope == DirectoryScope.MyStudents)
        {
            // Only people actually enrolled in something this creator published.
            query = query.Where(u => db.Enrollments
                .Any(e => e.StudentId == u.Id && e.Course.CreatorId == userId));
        }

        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = $"%{q.Trim()}%";
            query = query.Where(u => EF.Functions.ILike(u.FirstName + " " + u.LastName, term)
                                  || EF.Functions.ILike(u.Email, term));
        }

        var people = await query
            .OrderBy(u => u.FirstName).ThenBy(u => u.LastName)
            .Take(take)
            .Select(u => new { u.Id, u.FirstName, u.LastName, u.Email, u.AvatarUrl, u.Role })
            .ToListAsync(ct);

        return Ok(people
            .Select(u => new DirectoryEntryDto(u.Id, $"{u.FirstName} {u.LastName}".Trim(), u.Email, u.AvatarUrl, u.Role))
            .ToArray());
    }

    /// <summary>
    /// Opens a conversation with someone chosen from the directory, reusing an existing
    /// thread for the pair if there is one. Subject to the same reach as the directory:
    /// admins anyone, Pro creators their own enrolled students.
    /// </summary>
    [HttpPost("threads/direct")]
    [Authorize]
    public async Task<ActionResult<ChatThreadDto>> OpenDirectThread(
        OpenDirectThreadRequest request, CancellationToken ct)
    {
        var userId = User.UserId();
        if (request.UserId == userId)
            return BadRequest(new ApiError("self_thread", "You cannot message yourself."));

        var scope = DirectoryScopeFor();
        if (scope == DirectoryScope.None)
        {
            return User.Role() == UserRole.Creator
                ? StatusCode(StatusCodes.Status402PaymentRequired,
                    new ApiError("upgrade_required", "Messaging your students is part of the Pro plan."))
                : StatusCode(StatusCodes.Status403Forbidden,
                    new ApiError("forbidden", "Open a course you are enrolled in to message its creator."));
        }

        var other = await db.Users.FirstOrDefaultAsync(u => u.Id == request.UserId, ct);
        if (other is null) return NotFound(new ApiError("user_not_found", "No such user."));
        if (!other.IsActive)
            return BadRequest(new ApiError("account_disabled", "That account has been deactivated."));

        // Worded the same whichever way the block runs. Saying "they blocked you" hands
        // over a fact the person who blocked them did not choose to share.
        if (await chatAccess.BlockedBetweenAsync(userId, other.Id, ct))
            return StatusCode(StatusCodes.Status403Forbidden,
                new ApiError("conversation_closed", "This conversation is closed."));

        if (scope == DirectoryScope.MyStudents)
        {
            var isMyStudent = await db.Enrollments
                .AnyAsync(e => e.StudentId == other.Id && e.Course.CreatorId == userId, ct);

            if (!isMyStudent)
                return StatusCode(StatusCodes.Status403Forbidden,
                    new ApiError("not_your_student", "You can only message students enrolled in your courses."));
        }

        // Reuse any conversation this pair already has - including a course thread - rather
        // than opening a second one beside it.
        var (a, b) = ChatThread.Normalise(userId, other.Id);
        var existing = await db.ChatThreads
            .Include(t => t.ParticipantA).Include(t => t.ParticipantB).Include(t => t.Course)
            .Where(t => t.ParticipantAId == a && t.ParticipantBId == b)
            .OrderByDescending(t => t.LastMessageAt)
            .FirstOrDefaultAsync(ct);

        var thread = existing ?? await GetOrCreateAsync(userId, other.Id, courseId: null, ct);
        return Ok(thread.ToThreadDto(userId));
    }

    private enum DirectoryScope { None, Everyone, MyStudents }

    /// <summary>How far the caller's reach extends when starting a new conversation.</summary>
    private DirectoryScope DirectoryScopeFor()
    {
        if (User.Has(Permission.ManageUsers)) return DirectoryScope.Everyone;

        return User.Role() == UserRole.Creator && User.Has(Permission.ChatWithEnrolledStudents)
            ? DirectoryScope.MyStudents
            : DirectoryScope.None;
    }

    [HttpGet("threads/{threadId:guid}/messages")]
    public async Task<ActionResult<IEnumerable<ChatMessageDto>>> Messages(
        Guid threadId, [FromQuery] int take = 60, [FromQuery] DateTimeOffset? before = null, CancellationToken ct = default)
    {
        var userId = User.UserId();
        if (!await chatAccess.CanUseThreadAsync(threadId, userId, ct)) return Forbid();

        var query = db.ChatMessages.Include(m => m.Sender).Where(m => m.ThreadId == threadId);
        if (before is not null) query = query.Where(m => m.SentAt < before);

        var messages = await query
            .OrderByDescending(m => m.SentAt)
            .Take(Math.Clamp(take, 1, 200))
            .ToListAsync(ct);

        messages.Reverse();
        return Ok(messages.Select(m => m.ToDto()).ToArray());
    }

    [HttpPost("threads/{threadId:guid}/read")]
    public async Task<IActionResult> MarkRead(Guid threadId, CancellationToken ct)
    {
        var userId = User.UserId();
        if (!await chatAccess.CanUseThreadAsync(threadId, userId, ct)) return Forbid();

        // Per-user read position. Upserted by hand because two tabs marking the same
        // thread read at once would otherwise race into a duplicate key.
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO chat_reads ("ThreadId", "UserId", "LastReadAt")
            VALUES ({threadId}, {userId}, {DateTimeOffset.UtcNow})
            ON CONFLICT ("ThreadId", "UserId")
            DO UPDATE SET "LastReadAt" = EXCLUDED."LastReadAt"
            """, ct);

        // The "seen" tick on a direct thread still comes from the message itself.
        await db.ChatMessages
            .Where(m => m.ThreadId == threadId && m.SenderId != userId && m.ReadAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(m => m.ReadAt, DateTimeOffset.UtcNow), ct);

        return NoContent();
    }

    /// <summary>Finds the existing thread for this pair and course, or creates it.</summary>
    private async Task<ChatThread> GetOrCreateAsync(Guid me, Guid other, Guid? courseId, CancellationToken ct)
    {
        var (a, b) = ChatThread.Normalise(me, other);

        var thread = await db.ChatThreads
            .Include(t => t.ParticipantA).Include(t => t.ParticipantB).Include(t => t.Course)
            .FirstOrDefaultAsync(t => t.ParticipantAId == a && t.ParticipantBId == b && t.CourseId == courseId, ct);

        if (thread is not null) return thread;

        thread = new ChatThread
        {
            ParticipantAId = a, ParticipantBId = b, CourseId = courseId, CreatedById = me
        };
        db.ChatThreads.Add(thread);
        await db.SaveChangesAsync(ct);

        await db.Entry(thread).Reference(t => t.ParticipantA).LoadAsync(ct);
        await db.Entry(thread).Reference(t => t.ParticipantB).LoadAsync(ct);
        if (courseId is not null) await db.Entry(thread).Reference(t => t.Course).LoadAsync(ct);

        return thread;
    }

    /// <summary>
    /// Total unread across every conversation the caller can see, for the sidebar badge.
    ///
    /// Its own endpoint rather than summing the thread list: the badge is polled from the
    /// shell on every page, and loading every thread with its messages to produce one
    /// integer would be an absurd amount of work for it.
    /// </summary>
    [HttpGet("unread-count")]
    public async Task<ActionResult<int>> UnreadCount(CancellationToken ct)
    {
        var userId = User.UserId();

        var myCourseIds = await db.Enrollments.Where(e => e.StudentId == userId)
            .Select(e => e.CourseId)
            .Union(db.Courses.Where(c => c.CreatorId == userId).Select(c => c.Id))
            .ToListAsync(ct);

        var count = await db.ChatMessages
            .Where(m => m.SenderId != userId && m.DeletedAt == null)
            .Where(m =>
                (m.Thread.Kind == ChatThreadKind.Direct
                    && (m.Thread.ParticipantAId == userId || m.Thread.ParticipantBId == userId))
                || (m.Thread.Kind == ChatThreadKind.CourseGroup
                    && m.Thread.CourseId != null && myCourseIds.Contains(m.Thread.CourseId.Value)))
            .Where(m => !db.ChatReads.Any(r =>
                r.ThreadId == m.ThreadId && r.UserId == userId && r.LastReadAt >= m.SentAt))
            .CountAsync(ct);

        return Ok(count);
    }

    /// <summary>
    /// Opens (or creates) the group channel for a course. One per course; membership is
    /// the enrolment list plus the creator, so nothing has to be kept in step by hand.
    /// </summary>
    [HttpPost("threads/course/{courseId:guid}")]
    public async Task<ActionResult<ChatThreadDto>> OpenCourseGroup(Guid courseId, CancellationToken ct)
    {
        var userId = User.UserId();

        var course = await db.Courses.FirstOrDefaultAsync(c => c.Id == courseId, ct);
        if (course is null) return NotFound(new ApiError("course_not_found", "That course does not exist."));

        if (!await chatAccess.InCourseGroupAsync(courseId, userId, User.Role(), ct))
            return Forbid();

        var thread = await db.ChatThreads
            .Include(t => t.Course).Include(t => t.Messages)
            .FirstOrDefaultAsync(t => t.CourseId == courseId && t.Kind == ChatThreadKind.CourseGroup, ct);

        if (thread is null)
        {
            thread = new ChatThread
            {
                Kind = ChatThreadKind.CourseGroup,
                CourseId = courseId,
                CreatedById = userId,
            };
            db.ChatThreads.Add(thread);
            await db.SaveChangesAsync(ct);
            thread.Course = course;
        }

        var members = await db.Enrollments.CountAsync(e => e.CourseId == courseId, ct);
        return Ok(thread.ToThreadDto(userId, members + 1));
    }

    /// <summary>
    /// Removes one of the caller's own messages. Soft: the row stays so replies pointing
    /// at it do not dangle and a report already raised against it still has its evidence.
    /// </summary>
    [HttpDelete("messages/{messageId:guid}")]
    public async Task<IActionResult> DeleteMessage(Guid messageId, CancellationToken ct)
    {
        var userId = User.UserId();
        var message = await db.ChatMessages.FirstOrDefaultAsync(m => m.Id == messageId, ct);

        if (message is null) return NotFound(new ApiError("message_not_found", "That message is gone."));
        if (message.SenderId != userId)
            return Forbid();
        if (message.DeletedAt is not null) return NoContent();

        message.DeletedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>
    /// Searches the caller's own conversations. Scoped to one thread when given, otherwise
    /// across every thread they can read - and never into a thread they cannot.
    /// </summary>
    [HttpGet("search")]
    public async Task<ActionResult<IEnumerable<MessageSearchHitDto>>> Search(
        [FromQuery] string q, [FromQuery] Guid? threadId = null, CancellationToken ct = default)
    {
        var term = (q ?? string.Empty).Trim();
        if (term.Length < 2)
            return Ok(Array.Empty<MessageSearchHitDto>());

        var userId = User.UserId();

        if (threadId is { } only && !await chatAccess.CanUseThreadAsync(only, userId, ct))
            return Forbid();

        var myCourseIds = await db.Enrollments.Where(e => e.StudentId == userId)
            .Select(e => e.CourseId)
            .Union(db.Courses.Where(c => c.CreatorId == userId).Select(c => c.Id))
            .ToListAsync(ct);

        var hits = await db.ChatMessages
            .Include(m => m.Sender)
            .Include(m => m.Thread).ThenInclude(t => t.Course)
            .Include(m => m.Thread).ThenInclude(t => t.ParticipantA)
            .Include(m => m.Thread).ThenInclude(t => t.ParticipantB)
            .Where(m => m.DeletedAt == null && m.Body != null && EF.Functions.ILike(m.Body!, $"%{term}%"))
            .Where(m => threadId == null || m.ThreadId == threadId)
            .Where(m =>
                m.Thread.ParticipantAId == userId || m.Thread.ParticipantBId == userId
                || (m.Thread.Kind == ChatThreadKind.CourseGroup
                    && m.Thread.CourseId != null && myCourseIds.Contains(m.Thread.CourseId.Value)))
            .OrderByDescending(m => m.SentAt)
            .Take(50)
            .AsSplitQuery()
            .ToListAsync(ct);

        return Ok(hits.Select(m => new MessageSearchHitDto(
            m.Id,
            m.ThreadId,
            m.Thread.Kind == ChatThreadKind.CourseGroup
                ? m.Thread.Course?.Title ?? "Course"
                : m.Thread.CounterpartUser(userId).FullName,
            m.SenderId,
            m.Sender.FullName,
            m.Body ?? string.Empty,
            m.SentAt)).ToArray());
    }

    /// <summary>Who the caller has blocked.</summary>
    [HttpGet("blocks")]
    public async Task<ActionResult<IEnumerable<BlockedUserDto>>> Blocks(CancellationToken ct)
    {
        var userId = User.UserId();
        var rows = await db.UserBlocks
            .Where(b => b.BlockerId == userId)
            .Include(b => b.Blocked)
            .OrderByDescending(b => b.CreatedAt)
            .ToListAsync(ct);

        return Ok(rows.Select(b => new BlockedUserDto(
            b.BlockedId, b.Blocked.FullName, b.Blocked.AvatarUrl, b.CreatedAt)).ToArray());
    }

    [HttpPost("blocks/{userId:guid}")]
    public async Task<IActionResult> Block(Guid userId, CancellationToken ct)
    {
        var me = User.UserId();
        if (userId == me)
            return BadRequest(new ApiError("self_block", "You cannot block yourself."));

        if (!await db.Users.AnyAsync(u => u.Id == userId, ct))
            return NotFound(new ApiError("user_not_found", "No such person."));

        if (await db.UserBlocks.AnyAsync(b => b.BlockerId == me && b.BlockedId == userId, ct))
            return NoContent();

        db.UserBlocks.Add(new UserBlock { BlockerId = me, BlockedId = userId });
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpDelete("blocks/{userId:guid}")]
    public async Task<IActionResult> Unblock(Guid userId, CancellationToken ct)
    {
        var me = User.UserId();
        await db.UserBlocks
            .Where(b => b.BlockerId == me && b.BlockedId == userId)
            .ExecuteDeleteAsync(ct);
        return NoContent();
    }
}

/// <summary>Shared thread-membership check used by both the controller and the SignalR hub.</summary>
public class ChatAccess(CourseBridgeDbContext db)
{
    /// <summary>
    /// Whether this person may read and post in a thread.
    ///
    /// For a direct thread that is simply being one of the pair. For a course group it is
    /// being enrolled, having authored the course, or being an administrator - the group
    /// stores no membership of its own, so this is the only place it is decided.
    /// </summary>
    public async Task<bool> CanUseThreadAsync(Guid threadId, Guid userId, CancellationToken ct = default)
    {
        var thread = await db.ChatThreads.AsNoTracking()
            .Where(t => t.Id == threadId)
            .Select(t => new { t.Kind, t.ParticipantAId, t.ParticipantBId, t.CourseId })
            .FirstOrDefaultAsync(ct);

        if (thread is null) return false;

        if (thread.Kind == ChatThreadKind.Direct)
            return thread.ParticipantAId == userId || thread.ParticipantBId == userId;

        if (thread.CourseId is not { } courseId) return false;

        var role = await db.Users.AsNoTracking()
            .Where(u => u.Id == userId).Select(u => u.Role).FirstOrDefaultAsync(ct);

        return await InCourseGroupAsync(courseId, userId, role, ct);
    }

    /// <summary>Membership of a course's group channel, derived rather than stored.</summary>
    public async Task<bool> InCourseGroupAsync(
        Guid courseId, Guid userId, UserRole role, CancellationToken ct = default)
    {
        if (role == UserRole.Admin) return true;

        if (await db.Courses.AnyAsync(c => c.Id == courseId && c.CreatorId == userId, ct))
            return true;

        return await db.Enrollments.AnyAsync(e => e.CourseId == courseId && e.StudentId == userId, ct);
    }

    /// <summary>True when either person has blocked the other.</summary>
    public Task<bool> BlockedBetweenAsync(Guid a, Guid b, CancellationToken ct = default) =>
        db.UserBlocks.AnyAsync(
            x => (x.BlockerId == a && x.BlockedId == b) || (x.BlockerId == b && x.BlockedId == a), ct);

    public Task<ChatThread?> GetAsync(Guid threadId, CancellationToken ct = default) =>
        db.ChatThreads.FirstOrDefaultAsync(t => t.Id == threadId, ct);
}
