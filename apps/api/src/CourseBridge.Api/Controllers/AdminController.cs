using CourseBridge.Api.Auth;
using CourseBridge.Api.Contracts;
using CourseBridge.Domain.Entities;
using CourseBridge.Domain.Enums;
using CourseBridge.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CourseBridge.Api.Controllers;

[ApiController]
[Route("api/admin")]
public class AdminController(
    CourseBridgeDbContext db,
    Services.PlanService plans,
    Configuration.ConfigAuditLog audit) : ControllerBase
{
    /// <summary>
    /// What the platform owes each creator, and what it has kept.
    ///
    /// Read entirely from the per-enrolment snapshots - <c>AmountPaid</c>, <c>PlatformFee</c>
    /// and <c>CreatorEarnings</c> were fixed at the moment of sale. Recomputing from today's
    /// commission rate would quietly rewrite history every time an administrator edited it.
    ///
    /// Payments actually sent live in a separate ledger (<c>creator_payouts</c>), and what
    /// is owed is the difference. The platform has no payment provider wired up, so a row
    /// there is an administrator recording a transfer they made by other means.
    /// </summary>
    [HttpGet("payouts")]
    [RequiresPermission(Permission.ManageSubscriptions)]
    public async Task<ActionResult<PayoutSummaryDto>> Payouts(CancellationToken ct)
    {
        // Free enrolments carry zeroes, so they would only dilute the per-creator rows.
        var rows = await db.Enrollments
            .Where(e => e.AmountPaid > 0)
            .GroupBy(e => e.Course.CreatorId)
            .Select(g => new
            {
                CreatorId = g.Key,
                PaidEnrolments = g.Count(),
                GrossSales = g.Sum(e => e.AmountPaid),
                PlatformFee = g.Sum(e => e.PlatformFee),
                Earnings = g.Sum(e => e.CreatorEarnings),
                LastSaleAt = (DateTimeOffset?)g.Max(e => e.EnrolledAt),
            })
            .ToListAsync(ct);

        var creatorIds = rows.Select(r => r.CreatorId).ToList();
        var creators = await db.Users
            .Where(u => creatorIds.Contains(u.Id))
            .Select(u => new { u.Id, u.FirstName, u.LastName, u.Email, u.AvatarUrl })
            .ToListAsync(ct);

        var currency = await db.Courses
            .Where(c => !c.IsFree)
            .Select(c => c.Currency)
            .FirstOrDefaultAsync(ct) ?? "EUR";

        // What has already been sent, or is on its way. Failed payments are excluded, which
        // is what returns the amount to the creator's outstanding balance.
        var settled = await db.CreatorPayouts
            .Where(p => creatorIds.Contains(p.CreatorId) && p.Status != PayoutStatus.Failed)
            .GroupBy(p => p.CreatorId)
            .Select(g => new
            {
                CreatorId = g.Key,
                PaidOut = g.Sum(p => p.Amount),
                InFlight = g.Where(p => p.Status == PayoutStatus.Pending).Sum(p => p.Amount),
                LastPaidAt = (DateTimeOffset?)g.Where(p => p.Status == PayoutStatus.Paid).Max(p => p.PaidAt),
            })
            .ToDictionaryAsync(x => x.CreatorId, ct);

        var byCreator = rows
            .Join(creators, r => r.CreatorId, c => c.Id, (r, c) =>
            {
                settled.TryGetValue(c.Id, out var paid);
                var paidOut = paid?.PaidOut ?? 0m;

                return new CreatorPayoutDto(
                    c.Id, $"{c.FirstName} {c.LastName}".Trim(), c.AvatarUrl, c.Email,
                    r.PaidEnrolments, r.GrossSales, r.PlatformFee, r.Earnings, currency, r.LastSaleAt,
                    paidOut,
                    // Floored at zero: an overpayment is a thing to investigate, not a debt
                    // the creator owes back, and a negative here would subtract from the
                    // platform-wide total and hide somebody else's unpaid balance.
                    Math.Max(0m, r.Earnings - paidOut),
                    paid?.InFlight ?? 0m,
                    paid?.LastPaidAt);
            })
            .OrderByDescending(c => c.Outstanding)
            .ThenByDescending(c => c.Earnings)
            .ToArray();

        return Ok(new PayoutSummaryDto(
            byCreator.Sum(c => c.GrossSales),
            byCreator.Sum(c => c.PlatformFee),
            byCreator.Sum(c => c.Earnings),
            byCreator.Sum(c => c.PaidEnrolments),
            currency,
            byCreator.Sum(c => c.PaidOut),
            byCreator.Sum(c => c.Outstanding),
            byCreator.Count(c => c.Outstanding > 0),
            byCreator));
    }

    /// <summary>
    /// Every successful payment, newest first. Read-only by design: this is a log, and a
    /// refund or correction belongs in Stripe, where the money actually is.
    ///
    /// Filtered on a payment reference rather than on amount, because a fully discounted
    /// enrolment is still a transaction worth seeing, while a seeded or manually granted
    /// enrolment never went through Stripe and is not one.
    /// </summary>
    [HttpGet("payments")]
    [RequiresPermission(Permission.ManageSubscriptions)]
    public async Task<ActionResult<PagedResult<PaymentLogDto>>> Payments(
        [FromQuery] string? q,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken ct = default)
    {
        pageSize = Math.Clamp(pageSize, 1, 100);
        page = Math.Max(page, 1);

        var query = db.Enrollments
            .AsNoTracking()
            .Where(e => e.PaymentReference != null && e.PaidAt != null);

        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            query = query.Where(e =>
                EF.Functions.ILike(e.PaymentReference!, $"%{term}%")
                || EF.Functions.ILike(e.Course.Title, $"%{term}%")
                || EF.Functions.ILike(e.Student.FirstName + " " + e.Student.LastName, $"%{term}%")
                || EF.Functions.ILike(e.Student.Email, $"%{term}%")
                // The code too, so a campaign can be audited by searching for it.
                || (e.DiscountCodeUsed != null && EF.Functions.ILike(e.DiscountCodeUsed, $"%{term}%")));
        }

        var total = await query.CountAsync(ct);

        var items = await query
            .OrderByDescending(e => e.PaidAt)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(e => new PaymentLogDto(
                e.PaymentReference!,
                e.PaidAt!.Value,
                e.AmountPaid,
                e.Course.Currency,
                e.StudentId,
                e.Student.FirstName + " " + e.Student.LastName,
                e.Student.AvatarUrl,
                e.Student.Email,
                e.CourseId,
                e.Course.Title,
                e.DiscountCodeUsed,
                e.DiscountAmount))
            .ToListAsync(ct);

        return Ok(new PagedResult<PaymentLogDto>(items, total, page, pageSize));
    }

    /// <summary>
    /// How many creators are owed money, for the navigation badge.
    ///
    /// Deliberately the same arithmetic as <see cref="Payouts"/> rather than a cheaper
    /// approximation: a badge that disagrees with the screen it links to trains people to
    /// ignore it. It is a two-group-by query over sums, so the cost is not worth splitting.
    /// </summary>
    [HttpGet("payouts/count")]
    [RequiresPermission(Permission.ManageSubscriptions)]
    public async Task<ActionResult<int>> PayoutCount(CancellationToken ct)
    {
        var earned = await db.Enrollments
            .Where(e => e.AmountPaid > 0)
            .GroupBy(e => e.Course.CreatorId)
            .Select(g => new { CreatorId = g.Key, Earnings = g.Sum(e => e.CreatorEarnings) })
            .ToListAsync(ct);

        var settled = await db.CreatorPayouts
            .Where(p => p.Status != PayoutStatus.Failed)
            .GroupBy(p => p.CreatorId)
            .Select(g => new { CreatorId = g.Key, PaidOut = g.Sum(p => p.Amount) })
            .ToDictionaryAsync(x => x.CreatorId, x => x.PaidOut, ct);

        return Ok(earned.Count(e =>
            e.Earnings - (settled.TryGetValue(e.CreatorId, out var paid) ? paid : 0m) > 0));
    }

    /// <summary>
    /// Every transfer the platform has recorded, newest first.
    ///
    /// Ordered by when the payout was created rather than when it cleared, so a row does
    /// not jump around the list as its status changes - and a pending one still sits with
    /// the batch it was entered in.
    /// </summary>
    [HttpGet("payouts/history")]
    [RequiresPermission(Permission.ManageSubscriptions)]
    public async Task<ActionResult<PagedResult<PayoutHistoryDto>>> AllPayoutHistory(
        [FromQuery] PayoutStatus? status,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken ct = default)
    {
        pageSize = Math.Clamp(pageSize, 1, 100);
        page = Math.Max(page, 1);

        var query = db.CreatorPayouts.AsNoTracking().AsQueryable();
        if (status is not null) query = query.Where(p => p.Status == status);

        var total = await query.CountAsync(ct);

        var items = await query
            .OrderByDescending(p => p.CreatedAt)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(p => new PayoutHistoryDto(
                p.Id, p.CreatorId,
                p.Creator.FirstName + " " + p.Creator.LastName, p.Creator.AvatarUrl,
                p.Amount, p.Currency, p.Status, p.Reference, p.Note,
                p.CreatedAt, p.PaidAt, p.RecordedByName))
            .ToListAsync(ct);

        return Ok(new PagedResult<PayoutHistoryDto>(items, total, page, pageSize));
    }

    /// <summary>Every transfer recorded against one creator, newest first.</summary>
    [HttpGet("payouts/{creatorId:guid}/history")]
    [RequiresPermission(Permission.ManageSubscriptions)]
    public async Task<ActionResult<IReadOnlyList<PayoutRecordDto>>> PayoutHistory(
        Guid creatorId, CancellationToken ct)
    {
        var rows = await db.CreatorPayouts
            .Where(p => p.CreatorId == creatorId)
            .OrderByDescending(p => p.CreatedAt)
            .Select(p => new PayoutRecordDto(
                p.Id, p.CreatorId, p.Amount, p.Currency, p.Status,
                p.Reference, p.Note, p.CreatedAt, p.PaidAt, p.RecordedByName))
            .ToListAsync(ct);

        return Ok(rows);
    }

    /// <summary>
    /// Records money sent to a creator.
    ///
    /// The amount is taken from the request rather than inferred from the balance: a part
    /// payment is a normal thing, and "pay whatever is owed right now" would silently
    /// capture a sale that landed between the screen loading and the button being pressed.
    /// </summary>
    [HttpPost("payouts/{creatorId:guid}")]
    [RequiresPermission(Permission.ManageSubscriptions)]
    public async Task<ActionResult<PayoutRecordDto>> RecordPayout(
        Guid creatorId, RecordPayoutRequest request, CancellationToken ct)
    {
        if (request.Amount <= 0)
            return BadRequest(new ApiError("invalid_amount", "A payout has to be more than zero."));

        var creator = await db.Users
            .Where(u => u.Id == creatorId)
            .Select(u => new { u.Id })
            .FirstOrDefaultAsync(ct);
        if (creator is null)
            return NotFound(new ApiError("creator_not_found", "No such creator."));

        var currency = await db.Courses
            .Where(c => c.CreatorId == creatorId && !c.IsFree)
            .Select(c => c.Currency)
            .FirstOrDefaultAsync(ct) ?? "EUR";

        var actorId = User.UserId();
        var payout = new CreatorPayout
        {
            CreatorId = creatorId,
            Amount = request.Amount,
            Currency = currency,
            Status = request.AlreadyPaid ? PayoutStatus.Paid : PayoutStatus.Pending,
            PaidAt = request.AlreadyPaid ? DateTimeOffset.UtcNow : null,
            Reference = string.IsNullOrWhiteSpace(request.Reference) ? null : request.Reference.Trim(),
            Note = string.IsNullOrWhiteSpace(request.Note) ? null : request.Note.Trim(),
            RecordedById = actorId,
            RecordedByName = await db.Users.Where(u => u.Id == actorId)
                .Select(u => u.FirstName + " " + u.LastName).FirstOrDefaultAsync(ct) ?? "Administrator",
        };

        db.CreatorPayouts.Add(payout);
        await db.SaveChangesAsync(ct);

        return Ok(new PayoutRecordDto(
            payout.Id, payout.CreatorId, payout.Amount, payout.Currency, payout.Status,
            payout.Reference, payout.Note, payout.CreatedAt, payout.PaidAt, payout.RecordedByName));
    }

    /// <summary>
    /// Moves a recorded transfer between pending, paid and failed - confirming a payment
    /// that cleared, or releasing one that bounced back into the creator's balance.
    /// </summary>
    [HttpPatch("payouts/record/{id:guid}")]
    [RequiresPermission(Permission.ManageSubscriptions)]
    public async Task<IActionResult> UpdatePayout(Guid id, UpdatePayoutRequest request, CancellationToken ct)
    {
        var payout = await db.CreatorPayouts.FirstOrDefaultAsync(p => p.Id == id, ct);
        if (payout is null) return NotFound(new ApiError("payout_not_found", "No such payout."));

        payout.Status = request.Status;
        // Cleared now; cleared earlier keeps its original date, and a failure loses it.
        payout.PaidAt = request.Status switch
        {
            PayoutStatus.Paid => payout.PaidAt ?? DateTimeOffset.UtcNow,
            _ => null,
        };
        if (request.Reference is not null)
            payout.Reference = string.IsNullOrWhiteSpace(request.Reference) ? null : request.Reference.Trim();
        if (request.Note is not null)
            payout.Note = string.IsNullOrWhiteSpace(request.Note) ? null : request.Note.Trim();

        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>
    /// Every review on the platform, newest first, so one can actually be found.
    ///
    /// The delete already existed - <c>DELETE /api/courses/{id}/reviews?studentId=</c> admits
    /// an admin for anyone's review - but nothing in the product ever called it with a
    /// studentId, which made the capability unreachable. This is the screen that reaches it.
    ///
    /// Names are shown in full here regardless of the author's review-visibility setting:
    /// that preference governs what other *learners* see, and moderating an anonymous review
    /// you cannot attribute is not moderation.
    /// </summary>
    [HttpGet("reviews")]
    [RequiresPermission(Permission.ModerateCourses)]
    public async Task<ActionResult<PagedResult<AdminReviewDto>>> Reviews(
        [FromQuery] string? q,
        [FromQuery] int? rating,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken ct = default)
    {
        pageSize = Math.Clamp(pageSize, 1, 100);
        page = Math.Max(page, 1);

        var query = db.CourseReviews
            .Include(r => r.Student).Include(r => r.Course)
            .AsNoTracking()
            .AsQueryable();

        if (rating is >= 1 and <= 5) query = query.Where(r => r.Rating == rating);

        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = $"%{q.Trim()}%";
            query = query.Where(r =>
                EF.Functions.ILike(r.Body ?? "", term)
                || EF.Functions.ILike(r.Course.Title, term)
                || EF.Functions.ILike(r.Student.FirstName + " " + r.Student.LastName, term));
        }

        var total = await query.CountAsync(ct);

        var items = await query
            .OrderByDescending(r => r.CreatedAt)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(r => new AdminReviewDto(
                r.Id, r.CourseId, r.Course.Title,
                r.StudentId, r.Student.FirstName + " " + r.Student.LastName, r.Student.AvatarUrl,
                r.Rating, r.Body, r.ReplyBody, r.CreatedAt, r.UpdatedAt))
            .ToListAsync(ct);

        return Ok(new PagedResult<AdminReviewDto>(items, total, page, pageSize));
    }

    /// <summary>
    /// Everything about one account in a single call: who they are, what they are enrolled
    /// in and how far through, what they have paid, what they have published, and how much
    /// of the platform they are using. The first thing wanted when a real person writes in.
    /// </summary>
    [HttpGet("users/{id:guid}")]
    [RequiresPermission(Permission.ManageUsers)]
    public async Task<ActionResult<AdminUserDetailDto>> UserDetail(Guid id, CancellationToken ct)
    {
        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == id, ct);
        if (user is null) return NotFound(new ApiError("user_not_found", "No such user."));

        var tier = await db.Subscriptions.AsNoTracking()
            .Where(s => s.UserId == id && s.Status == SubscriptionStatus.Active)
            .OrderByDescending(s => s.Tier)
            .Select(s => (SubscriptionTier?)s.Tier)
            .FirstOrDefaultAsync(ct) ?? SubscriptionTier.Free;

        var enrolments = await db.Enrollments.AsNoTracking()
            .Where(e => e.StudentId == id)
            .OrderByDescending(e => e.EnrolledAt)
            .Select(e => new AdminEnrolmentDto(
                e.CourseId,
                e.Course.Title,
                e.EnrolledAt,
                e.Course.Lessons.Count == 0
                    ? 0
                    : e.Progress.Count(p => p.Completed) * 100 / e.Course.Lessons.Count,
                e.AmountPaid))
            .ToListAsync(ct);

        var authored = await db.Courses.AsNoTracking()
            .Where(c => c.CreatorId == id)
            .OrderByDescending(c => c.CreatedAt)
            .Select(c => new AdminAuthoredCourseDto(
                c.Id, c.Title, c.IsPublished, c.Enrollments.Count,
                c.Enrollments.Sum(e => (decimal?)e.CreatorEarnings) ?? 0m))
            .ToListAsync(ct);

        var currency = await db.Courses.Where(c => !c.IsFree)
            .Select(c => c.Currency).FirstOrDefaultAsync(ct) ?? "EUR";

        return Ok(new AdminUserDetailDto(
            user.Id, user.Email, user.FullName, user.PhoneNumber, user.AvatarUrl, user.Headline,
            user.Role, tier, user.IsActive, user.EmailVerified, user.CreatedAt, user.LastLoginAt,
            user.ProfileCompletedAt,
            await db.UserProfileDetails.AsNoTracking()
                .Where(d => d.UserId == id).Select(d => d.CountryCode).FirstOrDefaultAsync(ct),
            enrolments,
            authored,
            enrolments.Sum(e => e.AmountPaid),
            currency,
            await db.CourseReviews.CountAsync(r => r.StudentId == id, ct),
            await db.ChatThreads.CountAsync(t => t.ParticipantAId == id || t.ParticipantBId == id, ct)));
    }

    /// <summary>The report queue, open first and oldest-waiting first inside that.</summary>
    [HttpGet("reports")]
    [RequiresPermission(Permission.ModerateCourses)]
    public async Task<ActionResult<PagedResult<ReportDto>>> Reports(
        [FromQuery] ReportStatus? status,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken ct = default)
    {
        pageSize = Math.Clamp(pageSize, 1, 100);
        page = Math.Max(page, 1);

        var query = db.Reports.Include(r => r.Reporter).AsNoTracking().AsQueryable();
        if (status is not null) query = query.Where(r => r.Status == status);

        var total = await query.CountAsync(ct);

        var rows = await query
            // Open first; within a status, the one waiting longest comes first.
            .OrderBy(r => r.Status == ReportStatus.Open ? 0 : 1)
            .ThenBy(r => r.Status == ReportStatus.Open ? r.CreatedAt : DateTimeOffset.MaxValue)
            .ThenByDescending(r => r.CreatedAt)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .ToListAsync(ct);

        // How many open reports each of these things has - three people flagging the same
        // course is a different situation from one person doing it.
        var targets = rows.Select(r => r.TargetId).Distinct().ToList();
        var counts = await db.Reports
            .Where(r => targets.Contains(r.TargetId) && r.Status == ReportStatus.Open)
            .GroupBy(r => new { r.Target, r.TargetId })
            .Select(g => new { g.Key.Target, g.Key.TargetId, Count = g.Count() })
            .ToListAsync(ct);

        var items = rows.Select(r => new ReportDto(
            r.Id, r.Target, r.TargetId, r.TargetLabel, r.Reason, r.Details, r.Status,
            r.ReporterId, r.Reporter.FullName, r.Reporter.AvatarUrl, r.CreatedAt,
            r.ResolvedByName, r.ResolutionNote, r.ResolvedAt,
            counts.FirstOrDefault(c => c.Target == r.Target && c.TargetId == r.TargetId)?.Count ?? 0
        )).ToArray();

        return Ok(new PagedResult<ReportDto>(items, total, page, pageSize));
    }

    [HttpGet("reports/count")]
    [RequiresPermission(Permission.ModerateCourses)]
    public async Task<ActionResult<int>> OpenReportCount(CancellationToken ct) =>
        Ok(await db.Reports.CountAsync(r => r.Status == ReportStatus.Open, ct));

    /// <summary>
    /// Closes a report. Dismissing and acting are both resolutions - what matters is that
    /// somebody looked, and the note records what they concluded.
    /// </summary>
    [HttpPost("reports/{id:guid}/resolve")]
    [RequiresPermission(Permission.ModerateCourses)]
    public async Task<IActionResult> ResolveReport(
        Guid id, ResolveReportRequest request, CancellationToken ct)
    {
        if (request.Status == ReportStatus.Open)
            return BadRequest(new ApiError("invalid_status", "Pick dismissed or action taken."));

        var report = await db.Reports.FirstOrDefaultAsync(r => r.Id == id, ct);
        if (report is null) return NotFound(new ApiError("report_not_found", "No such report."));

        var actorId = User.UserId();
        report.Status = request.Status;
        report.ResolvedById = actorId;
        report.ResolvedByName = await db.Users.Where(u => u.Id == actorId)
            .Select(u => u.FirstName + " " + u.LastName).FirstOrDefaultAsync(ct) ?? "Reviewer";
        report.ResolutionNote = string.IsNullOrWhiteSpace(request.Note) ? null : request.Note.Trim();
        report.ResolvedAt = DateTimeOffset.UtcNow;

        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpGet("stats")]
    [RequiresPermission(Permission.ViewPlatformAnalytics)]
    public async Task<ActionResult<PlatformStatsDto>> Stats(CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;
        var stats = new PlatformStatsDto(
            TotalUsers: await db.Users.CountAsync(ct),
            Students: await db.Users.CountAsync(u => u.Role == UserRole.Student, ct),
            Creators: await db.Users.CountAsync(u => u.Role == UserRole.Creator, ct),
            Admins: await db.Users.CountAsync(u => u.Role == UserRole.Admin, ct),
            PublishedCourses: await db.Courses.CountAsync(c => c.IsPublished, ct),
            Enrollments: await db.Enrollments.CountAsync(ct),
            ActiveProSubs: await db.Subscriptions.CountAsync(s =>
                s.Tier == SubscriptionTier.Pro && s.Status == SubscriptionStatus.Active
                && (s.ExpiresAt == null || s.ExpiresAt > now), ct),
            ActiveUltimateSubs: await db.Subscriptions.CountAsync(s =>
                s.Tier == SubscriptionTier.Ultimate && s.Status == SubscriptionStatus.Active
                && (s.ExpiresAt == null || s.ExpiresAt > now), ct),
            GrossRevenue: await db.Enrollments.SumAsync(e => (decimal?)e.AmountPaid, ct) ?? 0m,
            // Recurring, not historical: there are no invoice records to total, so this is
            // what the current subscriber base bills each month at list prices.
            ProMonthlyRevenue: 0m,
            UltimateMonthlyRevenue: 0m,
            Currency: await plans.CurrencyAsync(ct));

        // Summed from each subscription's own snapshotted price, so raising a plan's price
        // does not retroactively inflate what existing subscribers are counted as paying.
        async Task<decimal> MrrAsync(SubscriptionTier tier) =>
            await db.Subscriptions
                .Where(s => s.Tier == tier && s.Status == SubscriptionStatus.Active
                         && (s.ExpiresAt == null || s.ExpiresAt > now))
                .SumAsync(s => (decimal?)s.MonthlyPrice, ct) ?? 0m;

        stats = stats with
        {
            ProMonthlyRevenue = await MrrAsync(SubscriptionTier.Pro),
            UltimateMonthlyRevenue = await MrrAsync(SubscriptionTier.Ultimate),
        };

        return Ok(stats);
    }

    /// <summary>
    /// Registrations and enrolments bucketed over time, for the overview charts.
    ///
    /// Buckets are computed in UTC, matching how CreatedAt is stored - a local-time
    /// grouping would shift counts across day boundaries depending on the viewer.
    /// </summary>
    [HttpGet("stats/signups")]
    [RequiresPermission(Permission.ViewPlatformAnalytics)]
    public async Task<ActionResult<SignupSeriesDto>> Signups(
        [FromQuery] string range = "week", CancellationToken ct = default)
    {
        var now = DateTimeOffset.UtcNow;
        var today = new DateTimeOffset(now.Year, now.Month, now.Day, 0, 0, 0, TimeSpan.Zero);

        // (bucket start, label) pairs, oldest first.
        List<(DateTimeOffset Start, DateTimeOffset End, string Label)> buckets = range switch
        {
            "year" =>
                // Four years back inclusive of this one.
                Enumerable.Range(0, 4)
                    .Select(i => new DateTimeOffset(now.Year - 3 + i, 1, 1, 0, 0, 0, TimeSpan.Zero))
                    .Select(start => (start, start.AddYears(1), start.Year.ToString()))
                    .ToList(),

            "month" =>
                // January to December of the current year.
                Enumerable.Range(1, 12)
                    .Select(m => new DateTimeOffset(now.Year, m, 1, 0, 0, 0, TimeSpan.Zero))
                    .Select(start => (start, start.AddMonths(1),
                        System.Globalization.CultureInfo.InvariantCulture.DateTimeFormat.GetAbbreviatedMonthName(start.Month)))
                    .ToList(),

            _ =>
                // The last seven days, today last.
                Enumerable.Range(0, 7)
                    .Select(i => today.AddDays(-6 + i))
                    .Select(start => (start, start.AddDays(1), start.ToString("ddd")))
                    .ToList(),
        };

        var from = buckets[0].Start;
        var to = buckets[^1].End;

        // The window is bounded, so pulling the timestamps and bucketing in memory keeps
        // the date maths in one place. A platform with millions of users would group in SQL.
        var registrations = await db.Users
            .Where(u => u.CreatedAt >= from && u.CreatedAt < to)
            .Select(u => new { u.CreatedAt, u.Role })
            .ToListAsync(ct);

        var createdAt = registrations.Select(r => r.CreatedAt).ToList();

        var enrolledAt = await db.Enrollments
            .Where(e => e.EnrolledAt >= from && e.EnrolledAt < to)
            .Select(e => e.EnrolledAt)
            .ToListAsync(ct);

        var points = buckets
            .Select(b => new SignupPointDto(
                b.Label, b.Start,
                createdAt.Count(c => c >= b.Start && c < b.End),
                enrolledAt.Count(c => c >= b.Start && c < b.End)))
            .ToArray();

        var normalised = range is "year" or "month" ? range : "week";
        return Ok(new SignupSeriesDto(
            normalised, points,
            points.Sum(p => p.Users),
            points.Sum(p => p.Enrollments),
            // Scoped to the same window as the chart, so the two read together.
            registrations.Count(r => r.Role == UserRole.Student),
            registrations.Count(r => r.Role == UserRole.Creator),
            registrations.Count(r => r.Role == UserRole.Admin)));
    }

    // ------------------------------------------------------------------
    // Plan pricing
    // ------------------------------------------------------------------

    /// <summary>The configurable plans, with what each tier is currently earning.</summary>
    [HttpGet("plans")]
    [RequiresPermission(Permission.ManageSubscriptions)]
    public async Task<ActionResult<IEnumerable<AdminPlanDto>>> Plans(CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;
        var prices = await plans.PricesAsync(ct);

        var active = await db.Subscriptions
            .Where(s => s.Status == SubscriptionStatus.Active && (s.ExpiresAt == null || s.ExpiresAt > now))
            .GroupBy(s => s.Tier)
            .Select(g => new { Tier = g.Key, Count = g.Count(), Revenue = g.Sum(x => x.MonthlyPrice) })
            .ToListAsync(ct);

        var editors = await db.PlanPrices
            .Where(p => p.UpdatedById != null)
            .Select(p => new { p.Tier, Name = p.UpdatedBy!.FirstName + " " + p.UpdatedBy.LastName })
            .ToListAsync(ct);

        var result = Services.PlanCopy.Order.Select(tier =>
        {
            var copy = Services.PlanCopy.ByTier[tier];
            var price = prices.GetValueOrDefault(tier);
            var usage = active.FirstOrDefault(a => a.Tier == tier);

            return new AdminPlanDto(
                tier,
                copy.Name,
                tier == SubscriptionTier.Free ? 0m : price?.MonthlyPrice ?? 0m,
                price?.Currency ?? Services.PlanCopy.FallbackCurrency,
                copy.Highlights,
                usage?.Count ?? 0,
                usage?.Revenue ?? 0m,
                price?.UpdatedAt ?? DateTimeOffset.UnixEpoch,
                editors.FirstOrDefault(e => e.Tier == tier)?.Name,
                tier != SubscriptionTier.Free);
        }).ToArray();

        return Ok(result);
    }

    /// <summary>
    /// Changes a tier's price. Existing subscribers keep the price they were sold - their
    /// snapshot is untouched - so this only affects subscriptions started from now on.
    /// </summary>
    [HttpPut("plans/{tier}")]
    [RequiresPermission(Permission.ManageSubscriptions)]
    public async Task<IActionResult> UpdatePlanPrice(
        SubscriptionTier tier, UpdatePlanPriceRequest request, CancellationToken ct)
    {
        if (tier == SubscriptionTier.Free)
            return BadRequest(new ApiError("free_is_free", "The Free plan's price is fixed at zero."));

        if (request.MonthlyPrice <= 0)
            return BadRequest(new ApiError("price_required", "A paid plan needs a price above zero."));

        var price = await db.PlanPrices.FirstOrDefaultAsync(p => p.Tier == tier, ct);
        if (price is null) return NotFound(new ApiError("plan_not_found", "No such plan."));

        var before = $"{price.MonthlyPrice:0.##} {price.Currency}";

        price.MonthlyPrice = request.MonthlyPrice;
        if (!string.IsNullOrWhiteSpace(request.Currency)) price.Currency = request.Currency.ToUpperInvariant();
        price.UpdatedAt = DateTimeOffset.UtcNow;
        price.UpdatedById = User.UserId();

        await db.SaveChangesAsync(ct);

        await audit.RecordAsync(User, ConfigArea.PlanPrice, tier.ToString(), $"{tier} plan price",
            before, $"{price.MonthlyPrice:0.##} {price.Currency}", ct);

        return NoContent();
    }

    [HttpGet("users")]
    [RequiresPermission(Permission.ManageUsers)]
    public async Task<ActionResult<PagedResult<AdminUserDto>>> Users(
        [FromQuery] string? q, [FromQuery] UserRole? role,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 20, CancellationToken ct = default)
    {
        pageSize = Math.Clamp(pageSize, 1, 100);
        var now = DateTimeOffset.UtcNow;

        var query = db.Users.Include(u => u.Subscriptions).AsQueryable();
        if (role is not null) query = query.Where(u => u.Role == role);
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = $"%{q.Trim()}%";
            query = query.Where(u => EF.Functions.ILike(u.Email, term)
                                  || EF.Functions.ILike(u.FirstName, term)
                                  || EF.Functions.ILike(u.LastName, term));
        }

        var total = await query.CountAsync(ct);
        var users = await query.OrderByDescending(u => u.CreatedAt)
            .Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);

        var items = users.Select(u =>
        {
            var active = u.Subscriptions
                .Where(s => s.Status == SubscriptionStatus.Active && (s.ExpiresAt == null || s.ExpiresAt > now))
                .Select(s => s.Tier).ToList();

            return new AdminUserDto(u.Id, u.Email, u.FullName, u.AvatarUrl, u.Role,
                active.Count == 0 ? SubscriptionTier.Free : active.Max(),
                u.IsActive, u.EmailVerified, u.CreatedAt, u.LastLoginAt);
        }).ToArray();

        return Ok(new PagedResult<AdminUserDto>(items, total, page, pageSize));
    }

    [HttpPost("users/{id:guid}/active")]
    [RequiresPermission(Permission.ManageUsers)]
    public async Task<IActionResult> SetActive(Guid id, [FromBody] bool active, CancellationToken ct)
    {
        if (id == User.UserId())
            return BadRequest(new ApiError("self_target", "You cannot disable your own account."));

        var changed = await db.Users.Where(u => u.Id == id)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.IsActive, active), ct);

        return changed == 0 ? NotFound(new ApiError("user_not_found", "No such user.")) : NoContent();
    }

    [HttpPost("users/{id:guid}/tier")]
    [RequiresPermission(Permission.ManageSubscriptions)]
    public async Task<IActionResult> SetTier(Guid id, [FromBody] SubscriptionTier tier, CancellationToken ct)
    {
        if (!await db.Users.AnyAsync(u => u.Id == id, ct))
            return NotFound(new ApiError("user_not_found", "No such user."));

        await db.Subscriptions.Where(s => s.UserId == id && s.Status == SubscriptionStatus.Active)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.Status, SubscriptionStatus.Cancelled), ct);

        db.Subscriptions.Add(new Domain.Entities.Subscription
        {
            UserId = id,
            Tier = tier,
            Status = SubscriptionStatus.Active,
            MonthlyPrice = await plans.PriceOfAsync(tier, ct),
            ExpiresAt = tier == SubscriptionTier.Free ? null : DateTimeOffset.UtcNow.AddMonths(1),
            ExternalReference = "granted-by-admin"
        });

        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpGet("courses")]
    [RequiresPermission(Permission.ManageAllCourses)]
    public async Task<ActionResult<PagedResult<CourseListItemDto>>> Courses(
        [FromQuery] string? q, [FromQuery] bool? published,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 20, CancellationToken ct = default)
    {
        pageSize = Math.Clamp(pageSize, 1, 100);
        page = Math.Max(page, 1);

        var query = db.Courses
            .Include(c => c.Creator).Include(c => c.Lessons)
            .Include(c => c.Enrollments).Include(c => c.Reviews)
            .AsSplitQuery();

        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = $"%{q.Trim()}%";
            // Admins look for courses by creator as often as by title.
            query = query.Where(c => EF.Functions.ILike(c.Title, term)
                                  || EF.Functions.ILike(c.Category, term)
                                  || EF.Functions.ILike(c.Creator.FirstName + " " + c.Creator.LastName, term)
                                  || EF.Functions.ILike(c.Creator.Email, term));
        }

        if (published is not null) query = query.Where(c => c.IsPublished == published);

        var total = await query.CountAsync(ct);
        var courses = await query
            .OrderByDescending(c => c.CreatedAt)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .ToListAsync(ct);

        return Ok(new PagedResult<CourseListItemDto>(
            courses.Select(c => Services.Mapping.ToListItem(c)).ToArray(), total, page, pageSize));
    }

    [HttpPost("courses/{id:guid}/published")]
    [RequiresPermission(Permission.ManageAllCourses)]
    public async Task<IActionResult> SetPublished(Guid id, [FromBody] bool published, CancellationToken ct)
    {
        var changed = await db.Courses.Where(c => c.Id == id)
            .ExecuteUpdateAsync(s => s.SetProperty(c => c.IsPublished, published), ct);

        return changed == 0 ? NotFound(new ApiError("course_not_found", "No such course.")) : NoContent();
    }
}
