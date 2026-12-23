using System.Security.Claims;
using CourseBridge.Api.Auth;
using CourseBridge.Domain.Entities;
using CourseBridge.Domain.Enums;
using CourseBridge.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace CourseBridge.Api.Configuration;

/// <summary>
/// Append-only record of who changed what, and from what to what.
///
/// The existing UpdatedBy/UpdatedAt columns answer "who last touched this"; they cannot
/// answer "what was the commission in March" or "who dropped the upload limit". This can.
///
/// Writes are deliberately best-effort: an audit failure must never be the reason a
/// legitimate configuration change is rejected. It is logged loudly instead.
/// </summary>
public class ConfigAuditLog(CourseBridgeDbContext db, ILogger<ConfigAuditLog> logger)
{
    public async Task RecordAsync(
        ClaimsPrincipal actor,
        ConfigArea area,
        string key,
        string label,
        string? oldValue,
        string newValue,
        CancellationToken ct = default)
    {
        // Nothing actually moved - do not pad the log with no-ops.
        if (string.Equals(oldValue, newValue, StringComparison.Ordinal)) return;

        try
        {
            var userId = actor.UserId();
            var name = actor.FindFirstValue(ClaimTypes.Name);

            if (string.IsNullOrWhiteSpace(name))
            {
                name = await db.Users.Where(u => u.Id == userId)
                    .Select(u => u.FirstName + " " + u.LastName)
                    .FirstOrDefaultAsync(ct) ?? "Unknown";
            }

            db.ConfigurationChanges.Add(new ConfigurationChange
            {
                Area = area,
                Key = Trim(key, 150),
                Label = Trim(label, 200),
                OldValue = oldValue is null ? null : Trim(oldValue, 200),
                NewValue = Trim(newValue, 200),
                ChangedById = userId,
                ChangedByName = Trim(name, 200),
            });

            await db.SaveChangesAsync(ct);
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Could not record configuration change {Area}/{Key}", area, key);
        }
    }

    private static string Trim(string value, int max) =>
        value.Length <= max ? value : value[..max];
}
