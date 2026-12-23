using CourseBridge.Api.Contracts;
using CourseBridge.Domain.Entities;
using CourseBridge.Domain.Enums;
using CourseBridge.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace CourseBridge.Api.Services;

/// <summary>
/// The marketing copy for each plan. Names and highlights are product text, so they live
/// in code; the price is configuration and lives in the database.
/// </summary>
public static class PlanCopy
{
    public const string FallbackCurrency = "EUR";

    public static readonly IReadOnlyDictionary<SubscriptionTier, (string Name, string[] Highlights)> ByTier =
        new Dictionary<SubscriptionTier, (string, string[])>
        {
            [SubscriptionTier.Free] = ("Free",
            [
                "Browse the full catalogue",
                "Enrol in free and paid courses",
                "Progress tracking across every lesson",
                "In-app PDF reader and lesson downloads"
            ]),
            [SubscriptionTier.Pro] = ("Pro",
            [
                "Everything in Free",
                "Live text chat with the creators you learn from",
                "Join creator-hosted online classes",
                "Creators: host group online classes"
            ]),
            [SubscriptionTier.Ultimate] = ("Ultimate",
            [
                "Everything in Pro",
                "One-to-one video calls with your creators",
                "Voice notes in chat",
                "Priority support"
            ]),
        };

    public static readonly SubscriptionTier[] Order =
        [SubscriptionTier.Free, SubscriptionTier.Pro, SubscriptionTier.Ultimate];
}

/// <summary>
/// Reads the configured plan prices. Every price the application quotes - the public plans
/// list, a new subscription's snapshot, the admin revenue figures - comes through here, so
/// an administrator changing a price changes all of them at once.
/// </summary>
public class PlanService(CourseBridgeDbContext db)
{
    public async Task<IReadOnlyDictionary<SubscriptionTier, PlanPrice>> PricesAsync(CancellationToken ct = default)
    {
        var rows = await db.PlanPrices.AsNoTracking().ToListAsync(ct);
        return rows.ToDictionary(p => p.Tier);
    }

    public async Task<decimal> PriceOfAsync(SubscriptionTier tier, CancellationToken ct = default)
    {
        // The Free tier is free by definition, never by configuration.
        if (tier == SubscriptionTier.Free) return 0m;

        var row = await db.PlanPrices.AsNoTracking().FirstOrDefaultAsync(p => p.Tier == tier, ct);
        return row?.MonthlyPrice ?? 0m;
    }

    public async Task<IReadOnlyList<PlanDto>> PlansAsync(CancellationToken ct = default)
    {
        var prices = await PricesAsync(ct);

        return PlanCopy.Order
            .Select(tier =>
            {
                var copy = PlanCopy.ByTier[tier];
                var price = prices.GetValueOrDefault(tier);
                return new PlanDto(
                    tier,
                    copy.Name,
                    tier == SubscriptionTier.Free ? 0m : price?.MonthlyPrice ?? 0m,
                    price?.Currency ?? PlanCopy.FallbackCurrency,
                    copy.Highlights);
            })
            .ToArray();
    }

    public async Task<string> CurrencyAsync(CancellationToken ct = default)
    {
        var row = await db.PlanPrices.AsNoTracking().FirstOrDefaultAsync(p => p.Tier == SubscriptionTier.Pro, ct);
        return row?.Currency ?? PlanCopy.FallbackCurrency;
    }
}
