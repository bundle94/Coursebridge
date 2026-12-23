using CourseBridge.Api.Auth;
using CourseBridge.Api.Contracts;
using CourseBridge.Api.Services;
using CourseBridge.Domain.Entities;
using CourseBridge.Domain.Enums;
using CourseBridge.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CourseBridge.Api.Controllers;

[ApiController]
[Route("api/subscriptions")]
public class SubscriptionsController(
    CourseBridgeDbContext db,
    AccessService access,
    ITokenService tokens,
    PlanService plans) : ControllerBase
{
    [HttpGet("plans")]
    [AllowAnonymous]
    public async Task<ActionResult<IEnumerable<PlanDto>>> GetPlans(CancellationToken ct) =>
        Ok(await plans.PlansAsync(ct));

    /// <summary>The permission matrix, so the client can explain exactly what a plan unlocks.</summary>
    [HttpGet("matrix")]
    [AllowAnonymous]
    public IActionResult Matrix() => Ok(RbacSeed.Matrix.Select(m => new
    {
        Role = m.Role.ToString(),
        Permission = m.Permission.ToString(),
        MinimumTier = m.MinimumTier.ToString()
    }));

    [HttpGet("mine")]
    [Authorize]
    public async Task<ActionResult<SubscriptionDto>> Mine(CancellationToken ct)
    {
        var userId = User.UserId();
        var sub = await db.Subscriptions
            .Where(s => s.UserId == userId && s.Status == SubscriptionStatus.Active)
            .OrderByDescending(s => s.Tier)
            .FirstOrDefaultAsync(ct);

        return Ok(sub is null
            ? new SubscriptionDto(SubscriptionTier.Free, SubscriptionStatus.Active, DateTimeOffset.UtcNow, null)
            : new SubscriptionDto(sub.Tier, sub.Status, sub.StartedAt, sub.ExpiresAt));
    }

    /// <summary>
    /// Switches the caller's plan. Payment is out of scope here - a real deployment would
    /// hand off to a provider and flip the tier from its webhook. A fresh access token is
    /// returned because the permission claims change with the tier.
    /// </summary>
    [HttpPost("change")]
    [Authorize]
    public async Task<IActionResult> Change(ChangeSubscriptionRequest request, CancellationToken ct)
    {
        var userId = User.UserId();
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null) return Unauthorized();

        await db.Subscriptions
            .Where(s => s.UserId == userId && s.Status == SubscriptionStatus.Active)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.Status, SubscriptionStatus.Cancelled), ct);

        var subscription = new Subscription
        {
            UserId = userId,
            Tier = request.Tier,
            Status = SubscriptionStatus.Active,
            // Snapshot: a later price change must not rewrite what this subscriber pays.
            MonthlyPrice = await plans.PriceOfAsync(request.Tier, ct),
            StartedAt = DateTimeOffset.UtcNow,
            ExpiresAt = request.Tier == SubscriptionTier.Free
                ? null
                : DateTimeOffset.UtcNow.AddMonths(request.Months)
        };

        db.Subscriptions.Add(subscription);
        await db.SaveChangesAsync(ct);

        var (tier, permissions) = await access.ResolveAsync(user, ct);
        var accessToken = tokens.CreateAccessToken(user, tier, permissions, out var expires);

        return Ok(new AuthResponse(accessToken, expires, user.ToProfile(tier, permissions)));
    }
}
