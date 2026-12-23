using CourseBridge.Domain.Entities;
using CourseBridge.Domain.Enums;
using CourseBridge.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace CourseBridge.Api.Configuration;

/// <summary>
/// Resolves what a role can do at a given tier, from the <c>role_permissions</c> table.
///
/// The matrix used to be a compiled-in array, which meant repackaging the plans - moving
/// video calls from Ultimate to Pro, say - was a code change and a deployment. It is now
/// data, editable by an administrator.
///
/// It is read on every sign-in and token refresh, so it is cached; every write path calls
/// <see cref="Invalidate"/>.
/// </summary>
public class PermissionMatrix(CourseBridgeDbContext db, IMemoryCache cache)
{
    private const string CacheKey = "rbac:matrix";
    private static readonly TimeSpan CacheFor = TimeSpan.FromMinutes(10);

    public record Row(UserRole Role, Permission Permission, SubscriptionTier MinimumTier);

    public async Task<IReadOnlyList<Row>> RowsAsync(CancellationToken ct = default)
    {
        if (cache.TryGetValue(CacheKey, out IReadOnlyList<Row>? cached) && cached is not null)
            return cached;

        var rows = await db.RolePermissions
            .AsNoTracking()
            .Select(r => new Row(r.Role, r.Permission, r.MinimumTier))
            .ToListAsync(ct);

        cache.Set(CacheKey, (IReadOnlyList<Row>)rows, CacheFor);
        return rows;
    }

    /// <summary>The permissions a role holds at this tier, and every tier below it.</summary>
    public async Task<IReadOnlySet<Permission>> ResolveAsync(
        UserRole role, SubscriptionTier tier, CancellationToken ct = default)
    {
        var rows = await RowsAsync(ct);
        return rows.Where(r => r.Role == role && r.MinimumTier <= tier)
                   .Select(r => r.Permission)
                   .ToHashSet();
    }

    public void Invalidate() => cache.Remove(CacheKey);

    /// <summary>
    /// Sets the lowest tier that grants a permission to a role, adding the row if the pair
    /// is not in the matrix yet. Returns the previous tier, or null if it was not granted.
    /// </summary>
    public async Task<SubscriptionTier?> SetAsync(
        UserRole role, Permission permission, SubscriptionTier minimumTier, CancellationToken ct = default)
    {
        var row = await db.RolePermissions
            .FirstOrDefaultAsync(r => r.Role == role && r.Permission == permission, ct);

        var previous = row?.MinimumTier;

        if (row is null)
        {
            db.RolePermissions.Add(new RolePermission
            {
                Id = SeedId(role, permission),
                Role = role,
                Permission = permission,
                MinimumTier = minimumTier
            });
        }
        else
        {
            row.MinimumTier = minimumTier;
        }

        await db.SaveChangesAsync(ct);
        Invalidate();
        return previous;
    }

    /// <summary>Removes a permission from a role. Returns the tier it had, if any.</summary>
    public async Task<SubscriptionTier?> RevokeAsync(
        UserRole role, Permission permission, CancellationToken ct = default)
    {
        var row = await db.RolePermissions
            .FirstOrDefaultAsync(r => r.Role == role && r.Permission == permission, ct);

        if (row is null) return null;

        var previous = row.MinimumTier;
        db.RolePermissions.Remove(row);
        await db.SaveChangesAsync(ct);
        Invalidate();
        return previous;
    }

    /// <summary>Matches the key scheme the seed data uses, so adds and re-adds are stable.</summary>
    private static int SeedId(UserRole role, Permission permission) => (int)role * 1000 + (int)permission;
}
