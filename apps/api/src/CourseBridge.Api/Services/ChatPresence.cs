using System.Collections.Concurrent;

namespace CourseBridge.Api.Services;

/// <summary>
/// Who currently has a chat-hub connection open.
///
/// Used to decide whether a message needs an email at all: someone with the app open has
/// already been told. In-process, so single-instance - the same limitation the live-class
/// presence registry has, and scaling out needs the same Redis backplane.
/// </summary>
public class ChatPresence
{
    // A user can have several tabs open, so this counts connections rather than flags a bool.
    private readonly ConcurrentDictionary<Guid, int> _connections = new();

    // When we last emailed a given person about a given thread.
    private readonly ConcurrentDictionary<(Guid User, Guid Thread), DateTimeOffset> _lastEmail = new();

    /// <summary>How long after emailing someone about a thread we stay quiet about it.</summary>
    private static readonly TimeSpan Quiet = TimeSpan.FromMinutes(30);

    public void Connected(Guid userId) =>
        _connections.AddOrUpdate(userId, 1, (_, count) => count + 1);

    public void Disconnected(Guid userId) =>
        _connections.AddOrUpdate(userId, 0, (_, count) => Math.Max(0, count - 1));

    public bool IsOnline(Guid userId) => _connections.TryGetValue(userId, out var count) && count > 0;

    /// <summary>
    /// True once per thread per quiet period. A conversation is a burst of messages; one email
    /// saying "you have a message" is useful, ten are a reason to turn email off entirely.
    /// </summary>
    public bool ShouldEmail(Guid userId, Guid threadId)
    {
        var now = DateTimeOffset.UtcNow;
        var key = (userId, threadId);

        if (_lastEmail.TryGetValue(key, out var last) && now - last < Quiet) return false;

        _lastEmail[key] = now;
        return true;
    }
}
