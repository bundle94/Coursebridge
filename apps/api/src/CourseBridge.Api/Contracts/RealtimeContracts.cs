using System.ComponentModel.DataAnnotations;
using CourseBridge.Domain.Enums;

namespace CourseBridge.Api.Contracts;

public record ChatThreadDto(
    Guid Id,
    Guid? CourseId,
    string CourseTitle,
    Guid CounterpartId,
    string CounterpartName,
    string? CounterpartAvatarUrl,
    UserRole CounterpartRole,
    string? LastMessagePreview,
    DateTimeOffset LastMessageAt,
    int UnreadCount,
    ChatThreadKind Kind = ChatThreadKind.Direct,
    /// <summary>How many people the course group reaches. Zero on a direct thread.</summary>
    int MemberCount = 0,
    /// <summary>True when the caller has blocked the other person in a direct thread.</summary>
    bool CounterpartBlocked = false);

public record ChatMessageDto(
    Guid Id,
    Guid ThreadId,
    Guid SenderId,
    string SenderName,
    string? SenderAvatarUrl,
    ChatMessageKind Kind,
    string? Body,
    string? MediaUrl,
    int? MediaDurationSeconds,
    DateTimeOffset SentAt,
    DateTimeOffset? ReadAt,
    string? MediaName = null,
    long? MediaSizeBytes = null,
    /// <summary>Set once the sender removes it; body and media are stripped.</summary>
    bool Deleted = false,
    Guid? ReplyToId = null,
    /// <summary>A short echo of what is being replied to, so the bubble can show it.</summary>
    string? ReplyToSenderName = null,
    string? ReplyToPreview = null);

public record SendMessageRequest
{
    [Required] public Guid ThreadId { get; init; }
    [MaxLength(4000)] public string? Body { get; init; }
    public ChatMessageKind Kind { get; init; } = ChatMessageKind.Text;
    public string? MediaUrl { get; init; }
    public int? MediaDurationSeconds { get; init; }
    [MaxLength(260)] public string? MediaName { get; init; }
    public long? MediaSizeBytes { get; init; }
    public Guid? ReplyToId { get; init; }
}

public record OpenThreadRequest([Required] Guid CourseId);

public record OpenDirectThreadRequest([Required] Guid UserId);

/// <summary>One hit from searching a thread's history.</summary>
public record MessageSearchHitDto(
    Guid MessageId,
    Guid ThreadId,
    string ThreadLabel,
    Guid SenderId,
    string SenderName,
    string Snippet,
    DateTimeOffset SentAt);

public record BlockedUserDto(Guid UserId, string FullName, string? AvatarUrl, DateTimeOffset BlockedAt);

/// <summary>A person an admin can start a conversation with, for the Messages search box.</summary>
public record DirectoryEntryDto(
    Guid Id, string FullName, string Email, string? AvatarUrl, UserRole Role);

// ---- Live classes ----

public record LiveClassDto(
    Guid Id,
    Guid CourseId,
    string CourseTitle,
    Guid HostId,
    string HostName,
    string? HostAvatarUrl,
    string Title,
    string? Description,
    DateTimeOffset ScheduledFor,
    int DurationMinutes,
    LiveClassStatus Status,
    IReadOnlyList<ParticipantDto> PresentParticipants);

public record ParticipantDto(Guid UserId, string FullName, string? AvatarUrl, DateTimeOffset JoinedAt);

public record ScheduleLiveClassRequest
{
    [Required] public Guid CourseId { get; init; }
    [Required, MaxLength(200)] public string Title { get; init; } = null!;
    [MaxLength(2000)] public string? Description { get; init; }
    [Required] public DateTimeOffset ScheduledFor { get; init; }
    /// <summary>
    /// Further occurrences of a repeating class. Each becomes a class of its own at the
    /// same time of day, so one can be cancelled or rescheduled without touching the rest.
    /// </summary>
    public List<DateTimeOffset>? RepeatDates { get; init; }
    [Range(5, 480)] public int DurationMinutes { get; init; } = 60;
}

// ---- WebRTC signalling payloads ----

public record RtcSignal(string FromConnectionId, Guid FromUserId, string FullName, string? AvatarUrl, string Payload);
