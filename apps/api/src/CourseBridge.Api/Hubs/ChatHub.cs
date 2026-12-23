using CourseBridge.Api.Auth;
using CourseBridge.Api.Contracts;
using CourseBridge.Api.Controllers;
using CourseBridge.Api.Services;
using CourseBridge.Domain.Entities;
using CourseBridge.Domain.Enums;
using CourseBridge.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace CourseBridge.Api.Hubs;

/// <summary>
/// Carries 1:1 chat between a student and a creator, plus the WebRTC offer/answer/ICE
/// exchange for a one-to-one video call on the same thread. Messages are persisted; the
/// signalling payloads are relayed only.
/// </summary>
[Authorize]
public class ChatHub(
    CourseBridgeDbContext db,
    ChatAccess chatAccess,
    ChatPresence presence,
    NotificationMailer mailer,
    ILogger<ChatHub> logger) : Hub
{
    /// <summary>Every connection joins a group named for the user, so we can ring them anywhere.</summary>
    private static string UserGroup(Guid userId) => $"user:{userId}";
    private static string ThreadGroup(Guid threadId) => $"thread:{threadId}";

    public override async Task OnConnectedAsync()
    {
        var userId = Context.User!.UserId();
        presence.Connected(userId);
        await Groups.AddToGroupAsync(Context.ConnectionId, UserGroup(userId));
        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        presence.Disconnected(Context.User!.UserId());
        await base.OnDisconnectedAsync(exception);
    }

    public async Task JoinThread(Guid threadId)
    {
        var userId = Context.User!.UserId();
        if (!await chatAccess.CanUseThreadAsync(threadId, userId))
            throw new HubException("You are not a participant in that conversation.");

        await Groups.AddToGroupAsync(Context.ConnectionId, ThreadGroup(threadId));
    }

    public Task LeaveThread(Guid threadId) =>
        Groups.RemoveFromGroupAsync(Context.ConnectionId, ThreadGroup(threadId));

    /// <summary>
    /// Persists and fans out a message. Text (emoji included) needs the Pro chat permission;
    /// voice notes additionally need the Ultimate one.
    /// </summary>
    public async Task<ChatMessageDto> SendMessage(SendMessageRequest request)
    {
        var user = Context.User!;
        var userId = user.UserId();

        var chatPermission = user.Role() == UserRole.Student
            ? Permission.ChatWithEnrolledCreator
            : Permission.ChatWithEnrolledStudents;

        if (!user.Has(chatPermission))
            throw new HubException("Live chat is part of the Pro plan.");

        if (request.Kind == ChatMessageKind.VoiceNote && !user.Has(Permission.SendVoiceNote))
            throw new HubException("Voice notes are part of the Ultimate plan.");

        var thread = await chatAccess.GetAsync(request.ThreadId)
            ?? throw new HubException("That conversation does not exist.");

        // Membership, which for a course group is derived from enrolment rather than
        // stored on the thread - so Includes() is not the question to ask there.
        if (!await chatAccess.CanUseThreadAsync(thread.Id, userId))
            throw new HubException("You are not a participant in that conversation.");

        if (request.Kind == ChatMessageKind.Text && string.IsNullOrWhiteSpace(request.Body))
            throw new HubException("The message is empty.");

        if (request.Kind == ChatMessageKind.VoiceNote && string.IsNullOrWhiteSpace(request.MediaUrl))
            throw new HubException("The voice note is missing its audio.");

        if (request.Kind is ChatMessageKind.Image or ChatMessageKind.File
            && string.IsNullOrWhiteSpace(request.MediaUrl))
            throw new HubException("The attachment is missing its file.");

        if (thread.Kind == ChatThreadKind.Direct
            && await chatAccess.BlockedBetweenAsync(userId, thread.CounterpartOf(userId)))
        {
            // Deliberately the same wording whichever way the block runs: telling someone
            // they have been blocked is information the person who blocked them did not
            // choose to share.
            throw new HubException("This conversation is closed.");
        }

        // A reply has to point at a message in this same thread; anything else would leak
        // a snippet of a conversation the sender may not be able to read.
        if (request.ReplyToId is { } replyTo
            && !await db.ChatMessages.AnyAsync(m => m.Id == replyTo && m.ThreadId == thread.Id))
        {
            throw new HubException("The message being replied to is not in this conversation.");
        }

        var message = new ChatMessage
        {
            ThreadId = thread.Id,
            SenderId = userId,
            Kind = request.Kind,
            Body = request.Kind == ChatMessageKind.Text ? request.Body!.Trim() : request.Body,
            MediaUrl = request.MediaUrl,
            MediaDurationSeconds = request.MediaDurationSeconds,
            MediaName = request.MediaName,
            MediaSizeBytes = request.MediaSizeBytes,
            ReplyToId = request.ReplyToId,
        };

        db.ChatMessages.Add(message);
        thread.LastMessageAt = message.SentAt;
        await db.SaveChangesAsync();
        await db.Entry(message).Reference(m => m.Sender).LoadAsync();
        if (message.ReplyToId is not null)
            await db.Entry(message).Reference(m => m.ReplyTo).Query().Include(r => r.Sender).LoadAsync();

        var dto = message.ToDto();
        await Clients.Group(ThreadGroup(thread.Id)).SendAsync("MessageReceived", dto);

        foreach (var recipient in await RecipientsOfAsync(thread, userId))
        {
            // Nudge them even if they do not currently have the thread open.
            await Clients.Group(UserGroup(recipient)).SendAsync("ThreadBumped", thread.Id, dto);

            // Email only reaches someone the app cannot: no connection open, and not
            // already told about this conversation in the last half hour.
            if (!presence.IsOnline(recipient) && presence.ShouldEmail(recipient, thread.Id))
                await mailer.NewMessageAsync(recipient, message.Sender.FullName, thread.Id);
        }

        return dto;
    }

    /// <summary>
    /// Everyone who should hear about a new message, other than its sender. One person for
    /// a direct thread; for a course group, the enrolled students and the creator.
    /// </summary>
    private async Task<IReadOnlyList<Guid>> RecipientsOfAsync(ChatThread thread, Guid senderId)
    {
        if (thread.Kind == ChatThreadKind.Direct)
            return [thread.CounterpartOf(senderId)];

        if (thread.CourseId is not { } courseId) return [];

        return await db.Enrollments.Where(e => e.CourseId == courseId)
            .Select(e => e.StudentId)
            .Union(db.Courses.Where(c => c.Id == courseId).Select(c => c.CreatorId))
            .Where(id => id != senderId)
            .ToListAsync();
    }

    public async Task Typing(Guid threadId, bool isTyping)
    {
        var userId = Context.User!.UserId();
        if (!await chatAccess.CanUseThreadAsync(threadId, userId)) return;

        await Clients.OthersInGroup(ThreadGroup(threadId))
            .SendAsync("TypingChanged", threadId, userId, isTyping);
    }

    public async Task MarkRead(Guid threadId)
    {
        var userId = Context.User!.UserId();
        if (!await chatAccess.CanUseThreadAsync(threadId, userId)) return;

        // Per-user read position. Upserted by hand because two tabs marking the same
        // thread read at once would otherwise race into a duplicate key.
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO chat_reads ("ThreadId", "UserId", "LastReadAt")
            VALUES ({threadId}, {userId}, {DateTimeOffset.UtcNow})
            ON CONFLICT ("ThreadId", "UserId")
            DO UPDATE SET "LastReadAt" = EXCLUDED."LastReadAt"
            """);

        // The "seen" tick on a direct thread still comes from the message itself.
        await db.ChatMessages
            .Where(m => m.ThreadId == threadId && m.SenderId != userId && m.ReadAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(m => m.ReadAt, DateTimeOffset.UtcNow));

        await Clients.OthersInGroup(ThreadGroup(threadId)).SendAsync("MessagesRead", threadId, userId);
    }

    // ------------------------------------------------------------------
    // One-to-one WebRTC signalling (Ultimate)
    // ------------------------------------------------------------------

    /// <summary>Rings the other participant of a thread. The caller needs the video permission.</summary>
    public async Task CallUser(Guid threadId)
    {
        var user = Context.User!;
        var userId = user.UserId();

        var videoPermission = user.Role() == UserRole.Student
            ? Permission.VideoCallEnrolledCreator
            : Permission.VideoCallStudents;

        if (!user.Has(videoPermission))
            throw new HubException("Video calling is part of the Ultimate plan.");

        var thread = await chatAccess.GetAsync(threadId) ?? throw new HubException("No such conversation.");
        if (!thread.Includes(userId))
            throw new HubException("You are not a participant in that conversation.");

        var callee = thread.CounterpartOf(userId);
        var me = await db.Users.FindAsync(userId);

        logger.LogInformation("Call from {Caller} on thread {Thread}", userId, threadId);
        await Clients.Group(UserGroup(callee))
            .SendAsync("IncomingCall", threadId, userId, me!.FullName, me.AvatarUrl);
    }

    /// <summary>Relays an SDP offer, SDP answer or ICE candidate to the thread's other side.</summary>
    public async Task SendSignal(Guid threadId, string payload)
    {
        var userId = Context.User!.UserId();
        var thread = await chatAccess.GetAsync(threadId) ?? throw new HubException("No such conversation.");
        if (!thread.Includes(userId))
            throw new HubException("You are not a participant in that conversation.");

        var peer = thread.CounterpartOf(userId);
        await Clients.Group(UserGroup(peer)).SendAsync("SignalReceived", threadId, userId, payload);
    }

    public async Task EndCall(Guid threadId)
    {
        var userId = Context.User!.UserId();
        var thread = await chatAccess.GetAsync(threadId);
        if (thread is null) return;
        if (!thread.Includes(userId)) return;

        var peer = thread.CounterpartOf(userId);
        await Clients.Group(UserGroup(peer)).SendAsync("CallEnded", threadId, userId);
    }
}
