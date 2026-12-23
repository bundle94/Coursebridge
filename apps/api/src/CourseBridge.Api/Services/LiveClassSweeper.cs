using CourseBridge.Api.Configuration;
using CourseBridge.Domain.Enums;
using CourseBridge.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace CourseBridge.Api.Services;

/// <summary>
/// Closes live classes that are past their scheduled end.
///
/// Nothing else does this: the host flips a class to Live by joining, but only an explicit
/// "End" flips it back, so a host who simply closes the tab would leave the class advertised
/// as live indefinitely.
///
/// Two rules, because a class legitimately running a few minutes over should not be cut off:
///   - idle (nobody connected) and past its end + grace  -> ended
///   - still occupied but far past its end                -> ended anyway
/// </summary>
public class LiveClassSweeper(IServiceScopeFactory scopeFactory, ILogger<LiveClassSweeper> logger)
    : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromMinutes(1);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(Interval);

        // Run once at start-up so a restart immediately tidies anything left open.
        do
        {
            try
            {
                await SweepAsync(stoppingToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Live class sweep failed");
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    private async Task SweepAsync(CancellationToken ct)
    {
        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<CourseBridgeDbContext>();
        var settings = scope.ServiceProvider.GetRequiredService<PlatformSettings>();

        var idleGrace = TimeSpan.FromMinutes(await settings.GetIntAsync(SettingKeys.LiveClassIdleGraceMinutes, ct));
        var hardStop = TimeSpan.FromMinutes(await settings.GetIntAsync(SettingKeys.LiveClassHardStopMinutes, ct));

        var open = (int[])[(int)LiveClassStatus.Scheduled, (int)LiveClassStatus.Live];
        var ended = (int)LiveClassStatus.Ended;

        // Expressed in SQL because the end time is ScheduledFor plus a per-row column, which
        // does not translate cleanly through LINQ.
        var closed = await db.Database.ExecuteSqlInterpolatedAsync(
            $"""
             UPDATE live_classes c
                SET "Status" = {ended}, "EndedAt" = now()
              WHERE c."Status" = ANY({open})
                AND (
                      now() > c."ScheduledFor" + make_interval(mins => c."DurationMinutes") + {hardStop}
                   OR (
                        now() > c."ScheduledFor" + make_interval(mins => c."DurationMinutes") + {idleGrace}
                        AND NOT EXISTS (
                            SELECT 1 FROM live_class_participants p
                             WHERE p."LiveClassId" = c."Id" AND p."IsPresent"
                        )
                      )
                    )
             """, ct);

        if (closed == 0) return;

        // Anyone still flagged present in a class that just closed is no longer there.
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"""
             UPDATE live_class_participants p
                SET "IsPresent" = false, "LeftAt" = COALESCE(p."LeftAt", now())
               FROM live_classes c
              WHERE p."LiveClassId" = c."Id" AND c."Status" = {ended} AND p."IsPresent"
             """, ct);

        logger.LogInformation("Closed {Count} overdue live class(es)", closed);
    }
}
