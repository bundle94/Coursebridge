using System.Collections.Concurrent;
using CourseBridge.Api.Auth;
using CourseBridge.Api.Contracts;
using CourseBridge.Api.Controllers;
using CourseBridge.Domain.Entities;
using CourseBridge.Domain.Enums;
using CourseBridge.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace CourseBridge.Api.Hubs;

public record RoomMember(string ConnectionId, Guid UserId, string FullName, string? AvatarUrl, bool IsHost);

/// <summary>
/// In-memory roster of who is connected to each room. A multi-instance deployment would
/// move this behind the SignalR backplane (Redis) rather than a static dictionary.
/// </summary>
public class LiveClassPresence
{
    private readonly ConcurrentDictionary<Guid, ConcurrentDictionary<string, RoomMember>> _rooms = new();

    public IReadOnlyCollection<RoomMember> Members(Guid classId) =>
        _rooms.TryGetValue(classId, out var room) ? room.Values.ToArray() : [];

    public void Add(Guid classId, RoomMember member) =>
        _rooms.GetOrAdd(classId, _ => new ConcurrentDictionary<string, RoomMember>())[member.ConnectionId] = member;

    public RoomMember? Remove(Guid classId, string connectionId)
    {
        if (!_rooms.TryGetValue(classId, out var room)) return null;
        room.TryRemove(connectionId, out var member);
        if (room.IsEmpty) _rooms.TryRemove(classId, out _);
        return member;
    }

    /// <summary>All rooms a connection is currently in, so a drop can be cleaned up.</summary>
    public IEnumerable<Guid> RoomsFor(string connectionId) =>
        _rooms.Where(kv => kv.Value.ContainsKey(connectionId)).Select(kv => kv.Key).ToArray();

    /// <summary>True when the user has no other connection left in the room.</summary>
    public bool HasOtherConnection(Guid classId, Guid userId, string excludingConnectionId) =>
        _rooms.TryGetValue(classId, out var room)
        && room.Values.Any(m => m.UserId == userId && m.ConnectionId != excludingConnectionId);
}

/// <summary>
/// The group video classroom. The hub is the signalling channel for a full-mesh WebRTC
/// call: each joiner is told about everyone already present, and initiates a peer
/// connection to each of them.
/// </summary>
[Authorize]
public class LiveClassHub(
    CourseBridgeDbContext db,
    LiveClassAccess liveAccess,
    LiveClassPresence presence,
    ILogger<LiveClassHub> logger) : Hub
{
    private static string RoomGroup(Guid classId) => $"class:{classId}";

    /// <summary>
    /// Lobby preview: the avatar bubbles shown before the user commits to joining.
    /// Does not put the caller in the room.
    /// </summary>
    public async Task<IEnumerable<ParticipantDto>> PeekLobby(Guid classId)
    {
        var userId = Context.User!.UserId();
        var liveClass = await liveAccess.LoadAsync(classId) ?? throw new HubException("No such class.");

        var access = await liveAccess.CanAttendAsync(liveClass, userId);
        if (!access.Allowed) throw new HubException(access.Message);

        return presence.Members(classId)
            .DistinctBy(m => m.UserId)
            .Select(m => new ParticipantDto(m.UserId, m.FullName, m.AvatarUrl, DateTimeOffset.UtcNow))
            .ToArray();
    }

    /// <summary>Enters the room and returns the peers already there, for the mesh to dial.</summary>
    public async Task<IEnumerable<RoomMember>> JoinRoom(Guid classId)
    {
        var userId = Context.User!.UserId();
        var liveClass = await liveAccess.LoadAsync(classId) ?? throw new HubException("No such class.");

        var access = await liveAccess.CanAttendAsync(liveClass, userId);
        if (!access.Allowed) throw new HubException(access.Message);

        // IsOver, not just Status: a host who closed the tab never wrote Ended, and the
        // sweeper may not have run yet.
        if (liveClass.IsOver(DateTimeOffset.UtcNow))
            throw new HubException("That class has ended.");

        var user = await db.Users.FindAsync(userId) ?? throw new HubException("Unknown user.");
        var existingPeers = presence.Members(classId).ToArray();

        var member = new RoomMember(Context.ConnectionId, userId, user.FullName, user.AvatarUrl,
            IsHost: liveClass.HostId == userId);

        presence.Add(classId, member);
        await Groups.AddToGroupAsync(Context.ConnectionId, RoomGroup(classId));
        await UpsertParticipantAsync(classId, userId, present: true);

        // The host entering flips the class to Live.
        if (member.IsHost && liveClass.Status == LiveClassStatus.Scheduled)
        {
            liveClass.Status = LiveClassStatus.Live;
            liveClass.StartedAt ??= DateTimeOffset.UtcNow;
            await db.SaveChangesAsync();
            await Clients.Group(RoomGroup(classId)).SendAsync("ClassStarted", classId);
        }

        await Clients.OthersInGroup(RoomGroup(classId)).SendAsync("PeerJoined", member);
        logger.LogInformation("{User} joined class {Class}", userId, classId);

        return existingPeers;
    }

    public async Task LeaveRoom(Guid classId)
    {
        await RemoveFromRoomAsync(classId, Context.ConnectionId);
        await Groups.RemoveFromGroupAsync(Context.ConnectionId, RoomGroup(classId));
    }

    /// <summary>Relays SDP / ICE to one specific peer connection in the room.</summary>
    public async Task SendSignal(Guid classId, string targetConnectionId, string payload)
    {
        var userId = Context.User!.UserId();
        var member = presence.Members(classId).FirstOrDefault(m => m.ConnectionId == Context.ConnectionId);
        if (member is null || member.UserId != userId)
            throw new HubException("You are not in that room.");

        await Clients.Client(targetConnectionId).SendAsync("SignalReceived",
            new RtcSignal(Context.ConnectionId, member.UserId, member.FullName, member.AvatarUrl, payload));
    }

    /// <summary>Mic/camera/screen-share state, mirrored on everyone's tiles.</summary>
    public async Task UpdateMediaState(Guid classId, bool micOn, bool cameraOn, bool screenSharing)
    {
        var member = presence.Members(classId).FirstOrDefault(m => m.ConnectionId == Context.ConnectionId);
        if (member is null) return;

        await Clients.OthersInGroup(RoomGroup(classId))
            .SendAsync("PeerMediaChanged", Context.ConnectionId, member.UserId, micOn, cameraOn, screenSharing);
    }

    /// <summary>Text side-channel during a class.</summary>
    public async Task SendRoomMessage(Guid classId, string body)
    {
        var member = presence.Members(classId).FirstOrDefault(m => m.ConnectionId == Context.ConnectionId);
        if (member is null) throw new HubException("You are not in that room.");
        if (string.IsNullOrWhiteSpace(body)) return;

        await Clients.Group(RoomGroup(classId)).SendAsync("RoomMessage", new
        {
            member.UserId,
            member.FullName,
            member.AvatarUrl,
            Body = body.Trim()[..Math.Min(1000, body.Trim().Length)],
            SentAt = DateTimeOffset.UtcNow
        });
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        foreach (var classId in presence.RoomsFor(Context.ConnectionId))
            await RemoveFromRoomAsync(classId, Context.ConnectionId);

        await base.OnDisconnectedAsync(exception);
    }

    private async Task RemoveFromRoomAsync(Guid classId, string connectionId)
    {
        var member = presence.Remove(classId, connectionId);
        if (member is null) return;

        await Clients.Group(RoomGroup(classId)).SendAsync("PeerLeft", connectionId, member.UserId);

        // Only mark them absent once their last connection for this room is gone.
        if (!presence.HasOtherConnection(classId, member.UserId, connectionId))
            await UpsertParticipantAsync(classId, member.UserId, present: false);
    }

    /// <summary>
    /// Records attendance, as one atomic statement.
    ///
    /// Read-then-insert loses a race that happens in normal use - two tabs, or a reconnect
    /// landing before the old socket is swept - and the unique index on
    /// (LiveClassId, UserId) rejected the loser. Catching the 23505 worked, but every
    /// clash still cost a failed round trip and an EF error in the log for something
    /// entirely expected. ON CONFLICT settles it in the database instead, so there is no
    /// losing insert to recover from and nothing to report.
    /// </summary>
    private Task UpsertParticipantAsync(Guid classId, Guid userId, bool present)
    {
        var now = DateTimeOffset.UtcNow;

        return db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO live_class_participants ("Id", "LiveClassId", "UserId", "JoinedAt", "LeftAt", "IsPresent")
            VALUES ({Guid.NewGuid()}, {classId}, {userId}, {now}, NULL, {present})
            ON CONFLICT ("LiveClassId", "UserId") DO UPDATE SET
                "IsPresent" = EXCLUDED."IsPresent",
                "JoinedAt"  = CASE WHEN EXCLUDED."IsPresent"
                                   THEN EXCLUDED."JoinedAt"
                                   ELSE live_class_participants."JoinedAt" END,
                "LeftAt"    = CASE WHEN EXCLUDED."IsPresent"
                                   THEN live_class_participants."LeftAt"
                                   ELSE EXCLUDED."JoinedAt" END
            """);
    }
}
