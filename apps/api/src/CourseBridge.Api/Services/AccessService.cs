using CourseBridge.Api.Configuration;
using CourseBridge.Domain.Entities;
using CourseBridge.Domain.Enums;
using CourseBridge.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace CourseBridge.Api.Services;

/// <summary>
/// Resolves the tier a user is currently entitled to and the permissions that follow from it.
/// Expired subscriptions silently fall back to Free.
/// </summary>
public class AccessService(CourseBridgeDbContext db, PermissionMatrix matrix)
{
    public async Task<SubscriptionTier> CurrentTierAsync(Guid userId, CancellationToken ct = default)
    {
        var now = DateTimeOffset.UtcNow;
        var subs = await db.Subscriptions
            .Where(s => s.UserId == userId
                     && s.Status == SubscriptionStatus.Active
                     && (s.ExpiresAt == null || s.ExpiresAt > now))
            .Select(s => s.Tier)
            .ToListAsync(ct);

        return subs.Count == 0 ? SubscriptionTier.Free : subs.Max();
    }

    public async Task<(SubscriptionTier Tier, IReadOnlySet<Permission> Permissions)> ResolveAsync(
        User user, CancellationToken ct = default)
    {
        var tier = await CurrentTierAsync(user.Id, ct);
        return (tier, await matrix.ResolveAsync(user.Role, tier, ct));
    }

    /// <summary>Ensures the Free subscription every new account starts with.</summary>
    public Subscription CreateFreeSubscription(Guid userId) => new()
    {
        UserId = userId,
        Tier = SubscriptionTier.Free,
        Status = SubscriptionStatus.Active,
        MonthlyPrice = 0m,
        ExpiresAt = null
    };
}
