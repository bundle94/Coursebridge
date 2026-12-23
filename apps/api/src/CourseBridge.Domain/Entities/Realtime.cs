using CourseBridge.Domain.Enums;

namespace CourseBridge.Domain.Entities;

/// <summary>
/// A 1:1 conversation between two people.
///
/// Usually it is a student and the creator of a course they are enrolled in, and the
/// enrolment is what authorises it - that thread carries the <see cref="CourseId"/>.
/// Admins may also open a direct thread with anyone, which has no course attached.
///
/// The pair is stored in a fixed order (see <see cref="Normalise"/>) so that one
/// conversation cannot exist twice under swapped participants.
/// </summary>
public class ChatThread
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public ChatThreadKind Kind { get; set; } = ChatThreadKind.Direct;

    /// <summary>
    /// The two people in a direct thread. Both null on a course group, where membership is
    /// whoever is enrolled rather than a fixed pair.
    /// </summary>
    public Guid? ParticipantAId { get; set; }
    public User? ParticipantA { get; set; }
    public Guid? ParticipantBId { get; set; }
    public User? ParticipantB { get; set; }

    /// <summary>The course that authorises this thread, or null for an admin direct message.</summary>
    public Guid? CourseId { get; set; }
    public Course? Course { get; set; }

    /// <summary>
    /// Who opened the thread. An empty thread is shown only to them - the other side should
    /// not see a conversation appear before anything has been said in it.
    /// Null for threads created before this was tracked.
    /// </summary>
    public Guid? CreatedById { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset LastMessageAt { get; set; } = DateTimeOffset.UtcNow;

    public ICollection<ChatMessage> Messages { get; set; } = new List<ChatMessage>();

    public bool Includes(Guid userId) => ParticipantAId == userId || ParticipantBId == userId;

    /// <summary>The participant who is not <paramref name="userId"/>. Direct threads only.</summary>
    public Guid CounterpartOf(Guid userId) =>
        (ParticipantAId == userId ? ParticipantBId : ParticipantAId)
        ?? throw new InvalidOperationException("A course group thread has no single counterpart.");

    public User CounterpartUser(Guid userId) =>
        (ParticipantAId == userId ? ParticipantB : ParticipantA)
        ?? throw new InvalidOperationException("A course group thread has no single counterpart.");

    /// <summary>Orders a pair deterministically, so (x,y) and (y,x) are the same thread.</summary>
    public static (Guid A, Guid B) Normalise(Guid first, Guid second) =>
        first.CompareTo(second) <= 0 ? (first, second) : (second, first);
}

public class ChatMessage
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ThreadId { get; set; }
    public ChatThread Thread { get; set; } = null!;
    public Guid SenderId { get; set; }
    public User Sender { get; set; } = null!;
    public ChatMessageKind Kind { get; set; } = ChatMessageKind.Text;
    /// <summary>Message body for text messages. May contain unicode emoji.</summary>
    public string? Body { get; set; }
    /// <summary>Stored audio file for voice notes.</summary>
    public string? MediaUrl { get; set; }
    public int? MediaDurationSeconds { get; set; }
    /// <summary>Original file name for an attachment, so it downloads as the user named it.</summary>
    public string? MediaName { get; set; }
    public long? MediaSizeBytes { get; set; }

    /// <summary>The message this one answers, when the sender picked one to reply to.</summary>
    public Guid? ReplyToId { get; set; }
    public ChatMessage? ReplyTo { get; set; }

    /// <summary>
    /// Set when the sender removes a message. The row stays so replies pointing at it do
    /// not dangle, and so a report already raised against it still has something to show.
    /// </summary>
    public DateTimeOffset? DeletedAt { get; set; }

    public DateTimeOffset SentAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? ReadAt { get; set; }
}

/// <summary>
/// How far one person has read in one thread.
///
/// <see cref="ChatMessage.ReadAt"/> cannot answer this: it is a single column on the
/// message, so in a course group the first member to read would mark it read for
/// everyone. That column stays for the "seen" tick on a direct thread, which is a
/// different question; unread counts come from here.
/// </summary>
public class ChatRead
{
    public Guid ThreadId { get; set; }
    public ChatThread Thread { get; set; } = null!;
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;
    public DateTimeOffset LastReadAt { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>
/// One person choosing not to hear from another.
///
/// Directional: blocking someone stops their messages reaching you, and yours reaching
/// them, without either of you disappearing from everybody else.
/// </summary>
public class UserBlock
{
    public Guid BlockerId { get; set; }
    public User Blocker { get; set; } = null!;
    public Guid BlockedId { get; set; }
    public User Blocked { get; set; } = null!;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public class LiveClass
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid CourseId { get; set; }
    public Course Course { get; set; } = null!;
    public Guid HostId { get; set; }
    public User Host { get; set; } = null!;
    public string Title { get; set; } = null!;
    public string? Description { get; set; }
    public DateTimeOffset ScheduledFor { get; set; }
    public int DurationMinutes { get; set; } = 60;
    public LiveClassStatus Status { get; set; } = LiveClassStatus.Scheduled;
    public DateTimeOffset? StartedAt { get; set; }
    public DateTimeOffset? EndedAt { get; set; }

    public ICollection<LiveClassParticipant> Participants { get; set; } = new List<LiveClassParticipant>();

    /// <summary>When the class is scheduled to finish. Not mapped - derived on read.</summary>
    public DateTimeOffset EndsAt => ScheduledFor.AddMinutes(DurationMinutes);

    /// <summary>
    /// True once the class is over, whatever the stored Status says. A class whose host never
    /// pressed "End" is still finished, and the UI must not keep advertising it as live.
    /// </summary>
    public bool IsOver(DateTimeOffset now) =>
        Status is LiveClassStatus.Ended or LiveClassStatus.Cancelled || now >= EndsAt;
}

public class LiveClassParticipant
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid LiveClassId { get; set; }
    public LiveClass LiveClass { get; set; } = null!;
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;
    public DateTimeOffset JoinedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? LeftAt { get; set; }
    /// <summary>True while the participant holds an open SignalR connection to the room.</summary>
    public bool IsPresent { get; set; }
}
