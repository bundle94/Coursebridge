using System.ComponentModel.DataAnnotations;
using CourseBridge.Domain.Enums;

namespace CourseBridge.Api.Contracts;

public record ApiError(string Code, string Message);

public record PagedResult<T>(IReadOnlyList<T> Items, int Total, int Page, int PageSize);

public record SubscriptionDto(SubscriptionTier Tier, SubscriptionStatus Status, DateTimeOffset StartedAt, DateTimeOffset? ExpiresAt);

public record ChangeSubscriptionRequest
{
    [Required] public SubscriptionTier Tier { get; init; }
    /// <summary>Billing period in months. Ignored for the Free tier.</summary>
    [Range(1, 24)] public int Months { get; init; } = 1;
}

public record PlanDto(SubscriptionTier Tier, string Name, decimal MonthlyPrice, string Currency, IReadOnlyList<string> Highlights);

public record UpdateProfileRequest
{
    [MaxLength(100)] public string? FirstName { get; init; }
    [MaxLength(100)] public string? LastName { get; init; }
    [Phone, MaxLength(32)] public string? PhoneNumber { get; init; }
    [MaxLength(160)] public string? Headline { get; init; }
    [MaxLength(2000)] public string? Bio { get; init; }
    public string? AvatarUrl { get; init; }
}

public record AdminUserDto(
    Guid Id, string Email, string FullName, string? AvatarUrl, UserRole Role, SubscriptionTier Tier,
    bool IsActive, bool EmailVerified, DateTimeOffset CreatedAt, DateTimeOffset? LastLoginAt);

public record PlatformStatsDto(
    int TotalUsers, int Students, int Creators, int Admins, int PublishedCourses,
    int Enrollments, int ActiveProSubs, int ActiveUltimateSubs, decimal GrossRevenue,
    /// <summary>Monthly recurring revenue from each paid tier, at current list prices.</summary>
    decimal ProMonthlyRevenue, decimal UltimateMonthlyRevenue, string Currency);

public record DeactivateAccountRequest
{
    /// <summary>Re-entered to prove the person at the keyboard owns the account.</summary>
    [Required] public string Password { get; init; } = null!;
}

public record DeactivationImpactDto(
    int PublishedCourses,
    int EnrolledStudents,
    int ActiveEnrollments,
    bool IsLastAdmin);

/// <summary>One bucket of the admin overview charts.</summary>
public record SignupPointDto(string Label, DateTimeOffset Start, int Users, int Enrollments);

public record SignupSeriesDto(
    string Range,
    IReadOnlyList<SignupPointDto> Points,
    int TotalUsers,
    int TotalEnrollments,
    /// <summary>Role split of the accounts registered inside this window.</summary>
    int Students, int Creators, int Admins);

public record AdminPlanDto(
    SubscriptionTier Tier,
    string Name,
    decimal MonthlyPrice,
    string Currency,
    IReadOnlyList<string> Highlights,
    int ActiveSubscribers,
    /// <summary>Recurring monthly revenue from this tier, at the prices subscribers were sold.</summary>
    decimal MonthlyRevenue,
    DateTimeOffset UpdatedAt,
    string? UpdatedBy,
    /// <summary>False for the Free tier, whose price is fixed at zero.</summary>
    bool Editable);

public record UpdatePlanPriceRequest
{
    [Range(0, 100000)] public decimal MonthlyPrice { get; init; }
    [MaxLength(3), MinLength(3)] public string? Currency { get; init; }
}

// ---- Platform configuration ----

public record PermissionRowDto(
    UserRole Role, string Permission, string Label, string Group, SubscriptionTier MinimumTier);

public record SetPermissionRequest
{
    [Required] public UserRole Role { get; init; }
    [Required] public string Permission { get; init; } = null!;
    /// <summary>Null revokes the permission from the role entirely.</summary>
    public SubscriptionTier? MinimumTier { get; init; }
}

public record SettingDto(
    string Key, string Group, string Label, string Description,
    string Kind, decimal Value, decimal Default, decimal Min, decimal Max, string? Unit,
    DateTimeOffset? UpdatedAt, string? UpdatedBy,
    /// <summary>Key of the toggle this setting is only relevant under, if any.</summary>
    string? DependsOn = null);

public record UpdateSettingRequest
{
    [Required] public string Key { get; init; } = null!;
    public decimal Value { get; init; }
}

public record CategoryDto(int Id, string Name, string Slug, int Position, bool IsActive, int CourseCount);

public record UpsertCategoryRequest
{
    [Required, MaxLength(80)] public string Name { get; init; } = null!;
    public int Position { get; init; }
    public bool IsActive { get; init; } = true;
}

public record ConfigChangeDto(
    Guid Id, ConfigArea Area, string Key, string Label,
    string? OldValue, string NewValue, string ChangedBy, DateTimeOffset ChangedAt);

// ---- Account security ----

public record ChangePasswordRequest
{
    [Required] public string CurrentPassword { get; init; } = null!;
    [Required, MinLength(8), MaxLength(128)] public string NewPassword { get; init; } = null!;
    /// <summary>Signs every other device out. On by default in the UI.</summary>
    public bool SignOutOtherSessions { get; init; } = true;
}

public record StartEmailChangeRequest
{
    [Required, EmailAddress, MaxLength(256)] public string NewEmail { get; init; } = null!;
    /// <summary>Re-entered, because an email change is an account-takeover vector.</summary>
    [Required] public string Password { get; init; } = null!;
}

public record ConfirmEmailChangeRequest
{
    [Required] public Guid RequestId { get; init; }
    [Required, StringLength(6, MinimumLength = 6)] public string Code { get; init; } = null!;
}

// ---- Password reset ----

public record StartPasswordResetRequest
{
    [Required, EmailAddress, MaxLength(256)] public string Email { get; init; } = null!;
}

public record VerifyPasswordResetRequest
{
    [Required] public Guid RequestId { get; init; }
    [Required, StringLength(6, MinimumLength = 6)] public string Code { get; init; } = null!;
}

public record CompletePasswordResetRequest
{
    [Required] public Guid RequestId { get; init; }
    [Required] public string ResetToken { get; init; } = null!;
    [Required, MinLength(8), MaxLength(128)] public string NewPassword { get; init; } = null!;
}

/// <summary>
/// Returned whether or not the address belongs to an account - the response must look
/// identical either way, or it becomes a way to test which emails are registered.
/// </summary>
public record PasswordResetStartedDto(Guid RequestId, int ExpiresInSeconds, string? DevOtp);

public record PasswordResetVerifiedDto(string ResetToken);

public record ResendEmailChangeRequest
{
    [Required] public Guid RequestId { get; init; }
}

public record EmailChangeStartedDto(Guid RequestId, string NewEmail, int ExpiresInSeconds, string? DevOtp);

// ---- Preferences ----

public record UserPreferencesDto(
    string TimeZoneId,
    ReviewVisibility ReviewVisibility,
    bool ShowProfilePublicly,
    bool AvailableForMessages,
    bool NotifyDesktopCalls,
    bool EmailOnNewMessage,
    bool EmailOnCourseDecision,
    bool EmailOnNewCourseReview,
    bool EmailOnLiveClassScheduled,
    decimal PlaybackSpeed,
    bool AutoplayNextLesson,
    bool SoundOnNewMessage);

// ---- Extra profile details ----

/// <summary>
/// What the extra-details form sends back. Everything is nullable: only a few fields are
/// required, and the rest are genuinely optional - a "prefer not to say" that silently
/// became mandatory would be worse than not asking.
/// </summary>
public record UpsertProfileDetailsRequest
{
    // Required
    [MaxLength(2)] public string? CountryCode { get; init; }
    public LearningGoal? PrimaryGoal { get; init; }
    public IReadOnlyList<int> CategoryIds { get; init; } = [];

    // Optional
    [MaxLength(120)] public string? City { get; init; }
    [MaxLength(16)] public string? PreferredLanguage { get; init; }
    public AgeBand? AgeBand { get; init; }
    public Gender? Gender { get; init; }
    [MaxLength(60)] public string? GenderSelfDescribed { get; init; }
    public ExperienceLevel? ExperienceLevel { get; init; }
    [MaxLength(120)] public string? JobRole { get; init; }
    [MaxLength(80)] public string? Industry { get; init; }
    public AcquisitionChannel? HeardAboutUs { get; init; }

    // Creators only; ignored for anyone else.
    [Range(0, 70)] public int? YearsTeaching { get; init; }
    public AudienceSize? ExistingAudience { get; init; }
    public CreatorMotivation? Motivation { get; init; }
    [MaxLength(160)] public string? Organisation { get; init; }
}

public record ProfileDetailsDto(
    string? CountryCode,
    string? City,
    string? PreferredLanguage,
    AgeBand? AgeBand,
    Gender? Gender,
    string? GenderSelfDescribed,
    LearningGoal? PrimaryGoal,
    ExperienceLevel? ExperienceLevel,
    string? JobRole,
    string? Industry,
    AcquisitionChannel? HeardAboutUs,
    int? YearsTeaching,
    AudienceSize? ExistingAudience,
    CreatorMotivation? Motivation,
    string? Organisation,
    IReadOnlyList<int> CategoryIds,
    DateTimeOffset? CompletedAt);

public record CountryDto(string Code, string Name);

/// <summary>
/// Everything the form needs to render, in one call: whether to ask at all, what the
/// person already answered, and the option lists.
/// </summary>
public record ProfileDetailsFormDto(
    bool Required,
    /// <summary>Whether the prompt may be closed without answering.</summary>
    bool Dismissible,
    ProfileDetailsDto Details,
    IReadOnlyList<CountryDto> Countries,
    IReadOnlyList<CategoryDto> Categories);

// ---- Payouts ----

/// <summary>
/// What one creator has earned, and what the platform kept.
///
/// Built from the per-enrolment snapshots rather than recomputed from the current
/// commission rate: changing the rate must not retroactively rewrite what someone is owed
/// for a sale that already happened.
/// </summary>
public record CreatorPayoutDto(
    Guid CreatorId,
    string FullName,
    string? AvatarUrl,
    string Email,
    int PaidEnrolments,
    decimal GrossSales,
    decimal PlatformFee,
    decimal Earnings,
    string Currency,
    DateTimeOffset? LastSaleAt,
    /// <summary>Paid plus in-flight. What has already been committed to this creator.</summary>
    decimal PaidOut,
    /// <summary>Earnings minus PaidOut. Never negative: an overpayment reads as settled.</summary>
    decimal Outstanding,
    /// <summary>Amount sitting in Pending, so an administrator can see a transfer is in flight.</summary>
    decimal InFlight,
    DateTimeOffset? LastPaidAt);

public record PayoutSummaryDto(
    decimal GrossSales,
    decimal PlatformFee,
    decimal CreatorEarnings,
    int PaidEnrolments,
    string Currency,
    decimal TotalPaidOut,
    decimal TotalOutstanding,
    /// <summary>Creators with money owed. This is the figure the navigation badge shows.</summary>
    int AwaitingPayout,
    IReadOnlyList<CreatorPayoutDto> Creators);

/// <summary>One recorded transfer, for a creator's payment history.</summary>
public record PayoutRecordDto(
    Guid Id,
    Guid CreatorId,
    decimal Amount,
    string Currency,
    PayoutStatus Status,
    string? Reference,
    string? Note,
    DateTimeOffset CreatedAt,
    DateTimeOffset? PaidAt,
    string? RecordedByName);

public record RecordPayoutRequest(
    decimal Amount,
    string? Reference,
    string? Note,
    /// <summary>
    /// True when the money has already landed. False records it as in flight, to be
    /// confirmed later - which is the honest state for a transfer that takes days.
    /// </summary>
    bool AlreadyPaid);

public record UpdatePayoutRequest(PayoutStatus Status, string? Reference, string? Note);

/// <summary>
/// A payout as it appears in the platform-wide history, which spans creators and so has
/// to name the one each row belongs to.
/// </summary>
public record PayoutHistoryDto(
    Guid Id,
    Guid CreatorId,
    string CreatorName,
    string? CreatorAvatarUrl,
    decimal Amount,
    string Currency,
    PayoutStatus Status,
    string? Reference,
    string? Note,
    DateTimeOffset CreatedAt,
    DateTimeOffset? PaidAt,
    string? RecordedByName);

// ---- Payments ----

/// <summary>
/// One successful payment, for the admin transaction log.
///
/// Read from the enrolment rather than from Stripe: the enrolment is what the platform
/// actually acted on, so a row here means somebody got access, not merely that a charge
/// was attempted. Stripe's own dashboard remains the authority on the money itself, which
/// is why the reference is shown in full - it is what you search there with.
/// </summary>
public record PaymentLogDto(
    string Reference,
    DateTimeOffset PaidAt,
    decimal Amount,
    string Currency,
    Guid PayerId,
    string PayerName,
    string? PayerAvatarUrl,
    string PayerEmail,
    Guid CourseId,
    string CourseTitle,
    string? DiscountCodeUsed,
    decimal DiscountAmount);

// ---- Review moderation ----

public record AdminReviewDto(
    Guid Id,
    Guid CourseId,
    string CourseTitle,
    Guid StudentId,
    string StudentName,
    string? StudentAvatarUrl,
    int Rating,
    string? Body,
    string? Reply,
    DateTimeOffset CreatedAt,
    DateTimeOffset? UpdatedAt);

// ---- User detail ----

/// <summary>
/// The whole picture of one account, for the moment somebody emails support. Read-only:
/// the actions an admin can take on a user already live on the Users list.
/// </summary>
public record AdminUserDetailDto(
    Guid Id,
    string Email,
    string FullName,
    string? PhoneNumber,
    string? AvatarUrl,
    string? Headline,
    UserRole Role,
    SubscriptionTier Tier,
    bool IsActive,
    bool EmailVerified,
    DateTimeOffset CreatedAt,
    DateTimeOffset? LastLoginAt,
    DateTimeOffset? ProfileCompletedAt,
    string? CountryCode,
    IReadOnlyList<AdminEnrolmentDto> Enrolments,
    IReadOnlyList<AdminAuthoredCourseDto> AuthoredCourses,
    decimal TotalPaid,
    string Currency,
    int ReviewsWritten,
    int ThreadCount);

public record AdminEnrolmentDto(
    Guid CourseId, string CourseTitle, DateTimeOffset EnrolledAt,
    int PercentComplete, decimal AmountPaid);

public record AdminAuthoredCourseDto(
    Guid CourseId, string Title, bool IsPublished, int Enrolments, decimal Earnings);

// ---- Reports ----

public record CreateReportRequest
{
    [Required] public ReportTarget Target { get; init; }
    [Required] public Guid TargetId { get; init; }
    [Required] public ReportReason Reason { get; init; }
    [MaxLength(2000)] public string? Details { get; init; }
}

public record ReportDto(
    Guid Id,
    ReportTarget Target,
    Guid TargetId,
    string TargetLabel,
    ReportReason Reason,
    string? Details,
    ReportStatus Status,
    Guid ReporterId,
    string ReporterName,
    string? ReporterAvatarUrl,
    DateTimeOffset CreatedAt,
    string? ResolvedByName,
    string? ResolutionNote,
    DateTimeOffset? ResolvedAt,
    /// <summary>How many open reports this same thing has, this one included.</summary>
    int ReportsOnTarget);

public record ResolveReportRequest
{
    [Required] public ReportStatus Status { get; init; }
    [MaxLength(2000)] public string? Note { get; init; }
}

/// <summary>
/// The commission a creator will be charged on a paid enrolment, for the course form's
/// pricing note. A rate, not a snapshot: what a given enrolment actually paid is stored
/// per row on the enrolment itself.
/// </summary>
public record PricingTermsDto(
    decimal CommissionPercent,
    /// <summary>Ceiling on the percentage for one enrolment. 0 means none.</summary>
    decimal CommissionCap,
    /// <summary>Flat amount added per paid enrolment. 0 means none.</summary>
    decimal OrderFee,
    string Currency);

/// <summary>
/// One bell-menu row. The text is whatever was stored when the event happened, so this
/// carries no ids to re-resolve beyond the slug it links to.
/// </summary>
public record NotificationDto(
    Guid Id,
    string Kind,
    string Title,
    string Body,
    string? ActorName,
    string? ActorAvatarUrl,
    Guid? CourseId,
    string? CourseSlug,
    DateTimeOffset CreatedAt,
    bool IsRead);

public record NotificationListDto(IReadOnlyList<NotificationDto> Items, int Unread, int Total);
