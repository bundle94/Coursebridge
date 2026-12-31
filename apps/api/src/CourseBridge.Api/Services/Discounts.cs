using CourseBridge.Domain.Entities;
using CourseBridge.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace CourseBridge.Api.Services;

public record DiscountOutcome(DiscountCode? Code, decimal AmountOff, string? Error)
{
    public static readonly DiscountOutcome None = new(null, 0m, null);
}

/// <summary>
/// Looks a discount code up and decides what it is worth against one course.
///
/// Shared between the quote the modal shows and the enrolment that charges, on purpose:
/// if those two disagree even slightly, a student is quoted one price and billed another.
/// Everything a code can be refused for lives here and nowhere else.
/// </summary>
public class Discounts(CourseBridgeDbContext db)
{
    public async Task<DiscountOutcome> EvaluateAsync(
        string? code, Course course, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(code)) return DiscountOutcome.None;

        // A free course has nothing to take off; saying so is clearer than silently
        // accepting a code that changes nothing.
        if (course.IsFree || course.Price <= 0)
            return new DiscountOutcome(null, 0m, "This course is already free.");

        var normalised = code.Trim().ToUpperInvariant();
        var found = await db.DiscountCodes.FirstOrDefaultAsync(c => c.Code == normalised, ct);

        if (found is null)
            return new DiscountOutcome(null, 0m, "That code was not recognised.");

        var now = DateTimeOffset.UtcNow;

        if (!found.IsActive) return new DiscountOutcome(null, 0m, "That code is no longer active.");
        if (found.StartsAt is not null && found.StartsAt > now)
            return new DiscountOutcome(null, 0m, "That code is not available yet.");
        if (found.EndsAt is not null && found.EndsAt < now)
            return new DiscountOutcome(null, 0m, "That code has expired.");
        if (found.MaxRedemptions > 0 && found.Redemptions >= found.MaxRedemptions)
            return new DiscountOutcome(null, 0m, "That code has been fully claimed.");
        if (found.CourseId is not null && found.CourseId != course.Id)
            return new DiscountOutcome(null, 0m, "That code does not apply to this course.");

        var off = found.AmountOff(course.Price);
        if (off <= 0) return new DiscountOutcome(null, 0m, "That code takes nothing off this price.");

        return new DiscountOutcome(found, off, null);
    }
}
