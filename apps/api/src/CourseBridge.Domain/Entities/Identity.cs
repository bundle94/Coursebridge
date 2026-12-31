using CourseBridge.Domain.Enums;

namespace CourseBridge.Domain.Entities;

public class User
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Email { get; set; } = null!;
    public string PasswordHash { get; set; } = null!;
    public string FirstName { get; set; } = null!;
    public string LastName { get; set; } = null!;
    public string? PhoneNumber { get; set; }
    public string? AvatarUrl { get; set; }
    public string? Headline { get; set; }
    public string? Bio { get; set; }
    public UserRole Role { get; set; }
    public bool EmailVerified { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? LastLoginAt { get; set; }

    /// <summary>
    /// When this person last answered the extra-details form. Null means never, which is
    /// what the prompt keys on - paired with the platform setting, so an administrator can
    /// turn the requirement on without anyone's answers being wiped.
    /// </summary>
    public DateTimeOffset? ProfileCompletedAt { get; set; }

    /// <summary>
    /// When this person last closed the extra-details prompt without answering it. Only
    /// meaningful while the prompt is closable: it is what the re-ask interval counts from,
    /// so putting the form off is remembered across devices rather than per browser.
    /// </summary>
    public DateTimeOffset? ProfilePromptDismissedAt { get; set; }

    public ICollection<Subscription> Subscriptions { get; set; } = new List<Subscription>();
    public ICollection<RefreshToken> RefreshTokens { get; set; } = new List<RefreshToken>();
    public ICollection<Enrollment> Enrollments { get; set; } = new List<Enrollment>();
    public ICollection<Course> AuthoredCourses { get; set; } = new List<Course>();

    public string FullName => $"{FirstName} {LastName}".Trim();
}

/// <summary>
/// Permissions attached to a role unconditionally, or only from a minimum tier upwards.
/// Seeded data - see RbacSeed.
/// </summary>
public class RolePermission
{
    public int Id { get; set; }
    public UserRole Role { get; set; }
    public Permission Permission { get; set; }
    /// <summary>Lowest subscription tier that unlocks this permission for this role.</summary>
    public SubscriptionTier MinimumTier { get; set; } = SubscriptionTier.Free;
}

public class Subscription
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;
    public SubscriptionTier Tier { get; set; } = SubscriptionTier.Free;
    public SubscriptionStatus Status { get; set; } = SubscriptionStatus.Active;

    /// <summary>
    /// The monthly price agreed when this subscription started. Snapshotted rather than
    /// read live from <see cref="PlanPrice"/>, so changing a plan's price never rewrites
    /// what existing subscribers are counted as paying.
    /// </summary>
    public decimal MonthlyPrice { get; set; }

    public DateTimeOffset StartedAt { get; set; } = DateTimeOffset.UtcNow;
    /// <summary>Null means it never expires (the Free tier).</summary>
    public DateTimeOffset? ExpiresAt { get; set; }
    public string? ExternalReference { get; set; }
}

public class RefreshToken
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;
    public string TokenHash { get; set; } = null!;
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? RevokedAt { get; set; }
    /// <summary>True when issued through "remember me" - carries the long lifetime.</summary>
    public bool Persistent { get; set; }
    public string? UserAgent { get; set; }

    public bool IsActive => RevokedAt is null && ExpiresAt > DateTimeOffset.UtcNow;
}

/// <summary>
/// Holds in-flight registrations between the OTP step and the final profile step,
/// so no User row exists until the whole wizard completes.
/// </summary>
public class RegistrationSession
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Email { get; set; } = null!;
    public UserRole Role { get; set; }
    public string OtpHash { get; set; } = null!;
    public DateTimeOffset OtpExpiresAt { get; set; }
    public int Attempts { get; set; }
    public int ResendCount { get; set; }
    /// <summary>
    /// When the current code was emailed. Drives the resend cooldown; kept as its own field
    /// rather than derived from the expiry, which moves when an admin edits the OTP lifetime.
    /// </summary>
    public DateTimeOffset OtpSentAt { get; set; } = DateTimeOffset.UtcNow;
    public bool OtpVerified { get; set; }
    public bool Completed { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>
/// The configurable price of a subscription tier. Names and marketing copy stay in code;
/// money lives here, so an administrator can change it without a deployment.
/// </summary>
public class PlanPrice
{
    public SubscriptionTier Tier { get; set; }
    public decimal MonthlyPrice { get; set; }
    public string Currency { get; set; } = "EUR";
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public Guid? UpdatedById { get; set; }
    public User? UpdatedBy { get; set; }
}

/// <summary>
/// One tunable platform setting, stored as text and parsed by key. A single table rather
/// than a column per setting, so adding a knob is seed data instead of a schema change -
/// and every one of them carries the same audit trail.
/// </summary>
public class PlatformSetting
{
    public string Key { get; set; } = null!;
    public string Value { get; set; } = null!;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public Guid? UpdatedById { get; set; }
    public User? UpdatedBy { get; set; }
}

/// <summary>A category a course can be filed under. Editable, unlike the old fixed list.</summary>
public class CourseCategory
{
    public int Id { get; set; }
    public string Name { get; set; } = null!;
    public string Slug { get; set; } = null!;
    public int Position { get; set; }
    public bool IsActive { get; set; } = true;
}

/// <summary>
/// One append-only record of a configuration change. Rows are never updated or deleted:
/// the point of the log is that it cannot be tidied up after the fact.
/// </summary>
public class ConfigurationChange
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public ConfigArea Area { get; set; }

    /// <summary>Machine key, e.g. "billing.commission_percent" or "Student:JoinLiveClass".</summary>
    public string Key { get; set; } = null!;

    /// <summary>How it was described at the time, so a later rename does not rewrite history.</summary>
    public string Label { get; set; } = null!;

    public string? OldValue { get; set; }
    public string NewValue { get; set; } = null!;

    public Guid? ChangedById { get; set; }
    public User? ChangedBy { get; set; }

    /// <summary>
    /// The actor's name, copied in. The foreign key is nulled if the account is removed,
    /// but an audit trail that forgets who did something is not much of an audit trail.
    /// </summary>
    public string ChangedByName { get; set; } = null!;

    public DateTimeOffset ChangedAt { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>
/// Per-user settings. A table of typed columns rather than a JSON blob, because some of
/// these are read server-side when rendering other people's views - review visibility
/// decides what name a reviewer's name is rendered as.
/// </summary>
public class UserPreferences
{
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;

    /// <summary>IANA zone, e.g. "Europe/Dublin". Live class times are shown in it.</summary>
    public string TimeZoneId { get; set; } = "UTC";

    // ---- Privacy ----
    public ReviewVisibility ReviewVisibility { get; set; } = ReviewVisibility.FullName;
    /// <summary>Whether the headline and bio appear on course pages.</summary>
    public bool ShowProfilePublicly { get; set; } = true;

    // ---- Availability (creators) ----
    /// <summary>When false, students see the creator as away before starting a conversation.</summary>
    public bool AvailableForMessages { get; set; } = true;

    // ---- Notifications ----
    public bool NotifyDesktopCalls { get; set; } = true;
    public bool EmailOnNewMessage { get; set; } = true;
    public bool EmailOnCourseDecision { get; set; } = true;
    public bool EmailOnNewCourseReview { get; set; } = true;
    public bool EmailOnLiveClassScheduled { get; set; } = true;

    // ---- Playback ----
    /// <summary>Remembered playback rate, 0.5 to 2.</summary>
    public decimal PlaybackSpeed { get; set; } = 1.0m;
    public bool AutoplayNextLesson { get; set; } = true;

    /// <summary>
    /// Play a short sound when a message arrives while the app is open. On by default:
    /// a chat you have to keep looking at is worse than one that tells you.
    /// </summary>
    public bool SoundOnNewMessage { get; set; } = true;

    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>
/// An in-flight email change. The new address is only written to the user once the code
/// sent to it has been entered, so a typo cannot lock somebody out of their account.
/// </summary>
public class EmailChangeRequest
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;
    public string NewEmail { get; set; } = null!;
    public string OtpHash { get; set; } = null!;
    public DateTimeOffset ExpiresAt { get; set; }
    public int Attempts { get; set; }
    public bool Completed { get; set; }
    /// <summary>
    /// When the current code was emailed - moves on every resend, unlike CreatedAt. Drives
    /// the cooldown, which is why the two cannot be the same field.
    /// </summary>
    public DateTimeOffset OtpSentAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>
/// A forgotten-password reset in flight.
///
/// Two stages on one row: the emailed code proves the person reads that mailbox, and the
/// reset token issued once the code checks out authorises the actual password change. The
/// split exists so the UI can tell someone their code was wrong before asking them to think
/// up a new password.
/// </summary>
public class PasswordResetRequest
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;
    public string OtpHash { get; set; } = null!;
    /// <summary>Set once the code has been accepted. Null until then.</summary>
    public string? ResetTokenHash { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public int Attempts { get; set; }
    public bool Completed { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>
/// Optional detail about a person, collected for analytics rather than to run the platform.
///
/// Kept apart from <see cref="User"/> deliberately. Nothing here is needed to sign in, enrol
/// or teach, so the row may simply not exist; separating it also means the analytics columns
/// can change without touching the table every request path reads.
/// </summary>
public class UserProfileDetails
{
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;

    // ---- Where ----
    /// <summary>ISO 3166-1 alpha-2, upper case. A closed list, so the segments group cleanly.</summary>
    public string? CountryCode { get; set; }
    public string? City { get; set; }
    /// <summary>BCP 47 language tag, e.g. "en" or "pt-BR".</summary>
    public string? PreferredLanguage { get; set; }

    // ---- Who ----
    public AgeBand? AgeBand { get; set; }
    public Gender? Gender { get; set; }
    /// <summary>Only meaningful when Gender is SelfDescribed.</summary>
    public string? GenderSelfDescribed { get; set; }

    // ---- Why ----
    public LearningGoal? PrimaryGoal { get; set; }
    public ExperienceLevel? ExperienceLevel { get; set; }
    public string? JobRole { get; set; }
    public string? Industry { get; set; }
    public AcquisitionChannel? HeardAboutUs { get; set; }

    // ---- Creator only ----
    public int? YearsTeaching { get; set; }
    public AudienceSize? ExistingAudience { get; set; }
    public CreatorMotivation? Motivation { get; set; }
    public string? Organisation { get; set; }

    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>
/// A topic someone says they care about, pointing at the same <see cref="CourseCategory"/>
/// rows the catalogue uses.
///
/// Reusing the catalogue's own categories rather than a separate list of tags is what makes
/// the interesting report possible: stated interest against actual enrolment, per category,
/// which tells creators what people want that nobody has built yet.
/// </summary>
public class UserInterest
{
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;
    public int CategoryId { get; set; }
    public CourseCategory Category { get; set; } = null!;
    public DateTimeOffset AddedAt { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>
/// Somebody flagging something. The platform's only route for trouble found *after*
/// publication - the review queue catches a course before it goes live and nothing watched
/// it afterwards.
///
/// The target is a type plus a bare id rather than four nullable foreign keys. That costs a
/// referential guarantee and buys the ability to report a new kind of thing without a
/// migration; a report about something since deleted is still worth keeping, so the lack of
/// a cascade is a feature here rather than an oversight.
/// </summary>
public class Report
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid ReporterId { get; set; }
    public User Reporter { get; set; } = null!;

    public ReportTarget Target { get; set; }
    public Guid TargetId { get; set; }

    /// <summary>
    /// What the thing was called when it was reported. Copied in, because the point of a
    /// report is often that the thing gets deleted - and a queue of unidentifiable ids is
    /// not a queue anyone can work.
    /// </summary>
    public string TargetLabel { get; set; } = null!;

    public ReportReason Reason { get; set; }
    public string? Details { get; set; }

    public ReportStatus Status { get; set; } = ReportStatus.Open;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public Guid? ResolvedById { get; set; }
    public User? ResolvedBy { get; set; }
    public string? ResolvedByName { get; set; }
    public string? ResolutionNote { get; set; }
    public DateTimeOffset? ResolvedAt { get; set; }
}

/// <summary>
/// One transfer of money to a creator.
///
/// The payouts screen was, until this existed, a pure aggregation over enrolments: it could
/// say what a creator had earned since the day they joined, and nothing at all about what
/// had been sent to them. A figure that only ever climbs is a report, not a worklist, and it
/// could never tell an administrator who still needs paying.
///
/// So what is stored is the payment, not the balance. Outstanding is derived - lifetime
/// earnings minus everything paid or in flight - because a stored balance drifts from the
/// enrolments it is supposed to summarise the moment anything is refunded or backfilled,
/// and the drift is silent.
/// </summary>
public class CreatorPayout
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid CreatorId { get; set; }
    public User Creator { get; set; } = null!;

    /// <summary>
    /// Recorded in full rather than as "pay off the balance", so a part payment is
    /// expressible and the row still means something once later sales move the balance.
    /// </summary>
    public decimal Amount { get; set; }

    public string Currency { get; set; } = "EUR";

    public PayoutStatus Status { get; set; } = PayoutStatus.Pending;

    /// <summary>The bank or provider reference, so a row here can be matched to a statement.</summary>
    public string? Reference { get; set; }

    public string? Note { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    /// <summary>Set when the transfer clears; null while it is pending or if it failed.</summary>
    public DateTimeOffset? PaidAt { get; set; }

    public Guid? RecordedById { get; set; }
    public User? RecordedBy { get; set; }

    /// <summary>
    /// Copied in for the same reason <see cref="Report.ResolvedByName"/> is: who authorised a
    /// payment has to survive that person's account being closed.
    /// </summary>
    public string? RecordedByName { get; set; }
}
