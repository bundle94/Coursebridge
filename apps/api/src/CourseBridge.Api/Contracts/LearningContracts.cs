using System.ComponentModel.DataAnnotations;
using CourseBridge.Domain.Enums;

namespace CourseBridge.Api.Contracts;

public record CreatorSummaryDto(
    Guid Id,
    string FullName,
    string? AvatarUrl,
    string? Headline,
    /// <summary>False when the creator has turned off direct messages in their settings.</summary>
    bool AvailableForMessages = true);

public record CourseListItemDto(
    Guid Id,
    string Title,
    string Slug,
    string? Summary,
    string? ThumbnailUrl,
    string Category,
    bool IsFree,
    decimal Price,
    string Currency,
    bool IsPublished,
    CourseReviewStatus ReviewStatus,
    int LessonCount,
    int EnrollmentCount,
    int TotalDurationSeconds,
    double? AverageRating,
    int ReviewCount,
    CreatorSummaryDto Creator,
    /// <summary>When the course was created, so "new in the catalogue" can be ordered.</summary>
    DateTimeOffset CreatedAt,
    /// <summary>
    /// A few enrolled students, for the stacked faces on a card. Defaults to empty: most
    /// callers do not need it, and fetching avatars for a list that will not show them is
    /// wasted work.
    /// </summary>
    IReadOnlyList<ParticipantDto> EnrolledPreview = null!);

public record CourseDetailDto(
    Guid Id,
    string Title,
    string Slug,
    string Description,
    string? Summary,
    string? ThumbnailUrl,
    string Category,
    IReadOnlyList<PrerequisiteDto> Prerequisites,
    bool IsFree,
    decimal Price,
    string Currency,
    bool IsPublished,
    CreatorSummaryDto Creator,
    /// <summary>Section headings, in order. Empty for a course that does not group.</summary>
    IReadOnlyList<CourseSectionDto> Sections,
    IReadOnlyList<LessonDto> Lessons,
    int EnrollmentCount,
    /// <summary>
    /// A handful of enrolled students, for the stacked faces on the course header. Capped
    /// server-side: the page shows five and a count, so sending every enrolment of a
    /// popular course would be wasted bytes.
    /// </summary>
    IReadOnlyList<ParticipantDto> EnrolledPreview,
    EnrollmentStateDto? Enrollment,
    RatingSummaryDto Rating,
    CourseReviewDto? MyReview,
    CourseReviewStatus ReviewStatus,
    DateTimeOffset? SubmittedForReviewAt,
    /// <summary>Reviewer feedback. Only sent to the course's own creator or an admin.</summary>
    IReadOnlyList<ReviewNoteDto> ReviewNotes);

/// <summary>
/// One prerequisite as the reader sees it. <paramref name="Slug"/> is populated only when
/// the entry points at a course that still exists and is live - a link into something
/// unpublished or deleted would be a dead end, so the text stands on its own instead.
/// </summary>
public record PrerequisiteDto(string Text, Guid? CourseId, string? Slug);

/// <summary>What the editor sends back. A null <paramref name="CourseId"/> is plain text.</summary>
public record PrerequisiteInput
{
    [Required, MaxLength(300)] public string Text { get; init; } = null!;
    public Guid? CourseId { get; init; }
}

/// <summary>A course as a typeahead result: enough to show a row and build a link.</summary>
public record CourseOptionDto(Guid Id, string Title, string Slug, string Category);

public record CourseSectionDto(Guid Id, string Title, int Position);

public record LessonDto(
    Guid Id,
    /// <summary>The section this lesson sits under, or null when it is ungrouped.</summary>
    Guid? SectionId,
    string Title,
    string? Description,
    int Position,
    string? VideoUrl,
    int DurationSeconds,
    bool IsPreview,
    IReadOnlyList<LessonResourceDto> Resources,
    LessonProgressDto? Progress,
    /// <summary>Automatic-caption state. Only meaningful to the course's own creator.</summary>
    TranscriptionStatus TranscriptionStatus = TranscriptionStatus.None,
    string? TranscriptionError = null);

public record LessonResourceDto(Guid Id, LessonResourceKind Kind, string Title, string Url, long SizeBytes);

public record LessonProgressDto(int SecondsWatched, bool Completed, DateTimeOffset UpdatedAt);

public record EnrollmentStateDto(
    Guid EnrollmentId,
    DateTimeOffset EnrolledAt,
    DateTimeOffset? CompletedAt,
    int LessonsCompleted,
    int LessonTotal,
    int PercentComplete,
    Guid? NextLessonId);

public record UpsertCourseRequest
{
    [Required, MaxLength(200)] public string Title { get; init; } = null!;
    [Required, MaxLength(8000)] public string Description { get; init; } = null!;
    [MaxLength(300)] public string? Summary { get; init; }
    [MaxLength(80)] public string Category { get; init; } = "General";
    public string? ThumbnailUrl { get; init; }
    public List<PrerequisiteInput> Prerequisites { get; init; } = new();
    public bool IsFree { get; init; } = true;
    [Range(0, 100000)] public decimal Price { get; init; }
    [MaxLength(3)] public string Currency { get; init; } = "EUR";
    public bool IsPublished { get; init; }
}

public record UpsertLessonRequest
{
    /// <summary>Null files the lesson outside every section.</summary>
    public Guid? SectionId { get; init; }
    [Required, MaxLength(200)] public string Title { get; init; } = null!;
    [MaxLength(4000)] public string? Description { get; init; }
    public int Position { get; init; }
    public string? VideoUrl { get; init; }
    [Range(0, 86400)] public int DurationSeconds { get; init; }
    public bool IsPreview { get; init; }
    public List<AddResourceRequest> Resources { get; init; } = new();
}

public record UpsertSectionRequest
{
    [Required, MaxLength(200)] public string Title { get; init; } = null!;
}

public record AddResourceRequest
{
    [Required] public LessonResourceKind Kind { get; init; }
    [Required, MaxLength(200)] public string Title { get; init; } = null!;
    [Required, MaxLength(1000)] public string Url { get; init; } = null!;
    public long SizeBytes { get; init; }
}

/// <summary>
/// One lesson's reach, for the creator's drop-off chart. Counts are of enrolled students,
/// so <see cref="Started"/> and <see cref="Completed"/> share a denominator and the series
/// can sit on one axis.
/// </summary>
public record LessonReachDto(
    Guid LessonId,
    string Title,
    int Position,
    Guid? SectionId,
    string? SectionTitle,
    /// <summary>Opened it far enough to register any watch time.</summary>
    int Started,
    int Completed);

public record CourseReachDto(int Enrolled, IReadOnlyList<LessonReachDto> Lessons);

/// <summary>
/// What enrolling would cost, with a code applied if one was given and accepted.
/// The same shape whether or not a code was sent, so the modal has one thing to render.
/// </summary>
public record EnrolmentQuoteDto(
    Guid CourseId,
    string Title,
    string? Summary,
    string? ThumbnailUrl,
    string Category,
    int LessonCount,
    int TotalDurationSeconds,
    CreatorSummaryDto Creator,
    bool IsFree,
    string Currency,
    /// <summary>The course's list price, before any code.</summary>
    decimal Price,
    /// <summary>What this student would actually pay.</summary>
    decimal Total,
    decimal DiscountAmount,
    string? AppliedCode,
    /// <summary>What the code is called, for the line under the price.</summary>
    string? DiscountLabel,
    /// <summary>Set when a code was sent and refused; the modal shows this as is.</summary>
    string? CodeError);

public record DiscountCodeDto(
    Guid Id, string Code, string Label, DiscountKind Kind, decimal Value,
    Guid? CourseId, string? CourseTitle,
    DateTimeOffset? StartsAt, DateTimeOffset? EndsAt,
    int MaxRedemptions, int Redemptions, bool IsActive, bool IsLive);

public record UpsertDiscountCodeRequest
{
    [Required, MaxLength(40)] public string Code { get; init; } = null!;
    [Required, MaxLength(120)] public string Label { get; init; } = null!;
    [Required] public DiscountKind Kind { get; init; }
    [Range(0.01, 100000)] public decimal Value { get; init; }
    public Guid? CourseId { get; init; }
    public DateTimeOffset? StartsAt { get; init; }
    public DateTimeOffset? EndsAt { get; init; }
    [Range(0, 1000000)] public int MaxRedemptions { get; init; }
    public bool IsActive { get; init; } = true;
}

/// <summary>
/// Where to send the browser to pay. <paramref name="Enrolled"/> is true when there was
/// nothing to pay - a free course, or a code that took the total to zero - in which case
/// the enrolment already exists and there is no URL.
/// </summary>
public record CheckoutSessionDto(string? Url, bool Enrolled, Guid? NextLessonId);

public record CheckoutRequest
{
    [MaxLength(40)] public string? DiscountCode { get; init; }
}

public record EnrolRequest
{
    [MaxLength(40)] public string? DiscountCode { get; init; }
}

public record LessonNoteDto(
    Guid Id, int Seconds, string Body, DateTimeOffset CreatedAt, DateTimeOffset? UpdatedAt);

public record UpsertLessonNoteRequest
{
    [Range(0, 86400)] public int Seconds { get; init; }
    [Required, MaxLength(2000)] public string Body { get; init; } = null!;
}

public record ProgressPingRequest
{
    [Required] public Guid LessonId { get; init; }
    [Range(0, 86400)] public int SecondsWatched { get; init; }
    public bool Completed { get; init; }
}

// ---- Reviews ----

public record CourseReviewDto(
    Guid Id,
    Guid CourseId,
    Guid StudentId,
    string StudentName,
    string? StudentAvatarUrl,
    int Rating,
    string? Body,
    DateTimeOffset CreatedAt,
    DateTimeOffset? UpdatedAt,
    bool IsMine,
    ReviewReplyDto? Reply);

/// <summary>A course creator's public response to one review.</summary>
public record ReviewReplyDto(
    string Body,
    Guid? AuthorId,
    string AuthorName,
    string? AuthorAvatarUrl,
    DateTimeOffset RepliedAt,
    DateTimeOffset? UpdatedAt);

public record UpsertReplyRequest
{
    [Required, MaxLength(2000)] public string Body { get; init; } = null!;
}

/// <summary>Average, total, and the 5..1 histogram used by the ratings breakdown bars.</summary>
public record RatingSummaryDto(double? Average, int Count, IReadOnlyDictionary<int, int> Distribution)
{
    public static RatingSummaryDto Empty => new(null, 0, new Dictionary<int, int>
    {
        [5] = 0, [4] = 0, [3] = 0, [2] = 0, [1] = 0
    });
}

public record UpsertReviewRequest
{
    [Range(1, 5)] public int Rating { get; init; }
    [MaxLength(2000)] public string? Body { get; init; }
}

// ---- Publishing review ----

public record ReviewNoteDto(
    Guid Id, Guid? LessonId, string? LessonTitle, string Body,
    CourseReviewStatus Decision, string AuthorName, DateTimeOffset CreatedAt);

public record ModerationQueueItemDto(
    Guid Id, string Title, string Slug, string Category, CreatorSummaryDto Creator,
    int LessonCount, int TotalDurationSeconds, bool IsFree, decimal Price,
    CourseReviewStatus ReviewStatus, DateTimeOffset? SubmittedForReviewAt, int TimesReturned,
    /// <summary>True when this has been through review before - an edit, not a first look.</summary>
    bool ReviewedBefore);

public record ModerationDetailDto(
    Guid Id, string Title, string Slug, string Description, string? Summary, string Category,
    IReadOnlyList<PrerequisiteDto> Prerequisites, bool IsFree, decimal Price, string Currency,
    CreatorSummaryDto Creator, CourseReviewStatus ReviewStatus,
    DateTimeOffset? SubmittedForReviewAt, DateTimeOffset? ReviewedAt, string? ReviewedBy,
    IReadOnlyList<LessonDto> Lessons, IReadOnlyList<ReviewNoteDto> Notes);

public record LessonNoteInput
{
    [Required] public Guid LessonId { get; init; }
    [Required, MaxLength(2000)] public string Body { get; init; } = null!;
}

public record ReviewDecisionRequest
{
    /// <summary>Approved, ChangesRequested or Rejected.</summary>
    [Required] public CourseReviewStatus Decision { get; init; }

    /// <summary>Overall feedback. Required unless the decision is Approved.</summary>
    [MaxLength(2000)] public string? Note { get; init; }

    /// <summary>Feedback against individual lessons.</summary>
    public List<LessonNoteInput> LessonNotes { get; init; } = new();
}

// ---- My learning ----

public record EnrolledCourseDto(
    CourseListItemDto Course,
    EnrollmentStateDto State,
    /// <summary>Title of the next unfinished lesson, so the card can name it.</summary>
    string? NextLessonTitle,
    /// <summary>Last time any lesson in this course was watched. Null if never opened.</summary>
    DateTimeOffset? LastWatchedAt,
    /// <summary>
    /// Runtime of the lessons still unwatched, so the list can say how much is left
    /// rather than how many items are left. Summed from the actual lessons rather than
    /// scaled from a percentage: lessons vary enough in length that a pro-rata estimate
    /// would be wrong in exactly the cases somebody is relying on it.
    /// </summary>
    int RemainingSeconds);

/// <summary>How the enrolment list is ordered. Last watched is the default: this is the
/// page someone opens to carry on, so the thing they were last doing belongs at the top.</summary>
public enum EnrolmentSort
{
    LastWatched = 1,
    RecentlyEnrolled = 2,
    Title = 3,
    Progress = 4,
}

public enum EnrolmentFilter
{
    All = 1,
    InProgress = 2,
    Completed = 3,
}

/// <summary>
/// Counts for every tab, not just the one being shown. The client cannot work these out
/// once the list is paginated - it only ever holds one page.
/// </summary>
public record EnrolmentCountsDto(int All, int InProgress, int Completed);

public record MyLearningResponse(
    IReadOnlyList<EnrolledCourseDto> Items,
    int Total,
    int Page,
    int PageSize,
    EnrolmentCountsDto Counts);

public record LearningStatsDto(
    /// <summary>Genuine watch time, accumulated per day as it happens.</summary>
    int SecondsThisMonth,
    int SecondsAllTime,
    /// <summary>Days this month with any watching at all.</summary>
    int ActiveDaysThisMonth,
    int LessonsCompleted,
    int CoursesCompleted,
    /// <summary>When watch-time recording began, so a short history can be explained.</summary>
    DateOnly? TrackingSince);

/// <summary>One day of the current week, for the activity strip.</summary>
public record LearningDayDto(DateOnly Date, bool Active, bool IsToday);

/// <summary>
/// Monday to Sunday of the week in progress, each day flagged for whether anything was
/// watched. Read from the daily totals, so a day counts when time was actually watched
/// rather than when a lesson happened to be marked complete.
/// </summary>
public record LearningWeekDto(IReadOnlyList<LearningDayDto> Days, int ActiveDays);

/// <summary>How the range dropdown over the watch-time chart is expressed.</summary>
public enum WatchRange { Week, Month, Year }

/// <summary>One category's watch time, one figure per bucket, aligned to <c>Labels</c>.</summary>
public record WatchSeriesEntryDto(string Category, int[] Seconds);

public record WatchSeriesDto(string[] Labels, WatchSeriesEntryDto[] Series, int TotalSeconds);

/// <summary>A course being promoted between lessons, and how long before it can be skipped.</summary>
public record PromoDto(CourseListItemDto Course, string Reason, int SkipAfterSeconds);

/// <summary>A booked video advert as the player needs it. No booking detail leaks here.</summary>
public record AdvertPlaybackDto(
    Guid Id,
    string Advertiser,
    string VideoUrl,
    int DurationSeconds,
    string? ClickThroughUrl,
    int SkipAfterSeconds,
    /// <summary>No skip control at all; the advert must play out.</summary>
    bool NotSkippable);

/// <summary>
/// What to show around a lesson: a booked video advert, a course promo, or neither.
/// One endpoint rather than two, so the client does not have to know the precedence.
/// </summary>
public record AdBreakDto(AdvertPlaybackDto? Advert, PromoDto? Promo);

/// <summary>One advert as the admin console lists it, booking detail and counters included.</summary>
public record AdvertDto(
    Guid Id,
    string Title,
    string Advertiser,
    string VideoUrl,
    int DurationSeconds,
    string? ClickThroughUrl,
    DateTimeOffset StartsAt,
    DateTimeOffset EndsAt,
    bool IsActive,
    bool NotSkippable,
    int Priority,
    /// <summary>Scheduled, Live, Ended or Off - derived, never stored.</summary>
    string Status,
    long Impressions,
    long Clicks,
    DateTimeOffset CreatedAt);

public record UpsertAdvertRequest
{
    [Required, MaxLength(200)] public string Title { get; init; } = null!;
    [Required, MaxLength(120)] public string Advertiser { get; init; } = null!;
    [Required, MaxLength(1000)] public string VideoUrl { get; init; } = null!;
    public int DurationSeconds { get; init; }
    [MaxLength(2000)] public string? ClickThroughUrl { get; init; }
    [Required] public DateTimeOffset StartsAt { get; init; }
    [Required] public DateTimeOffset EndsAt { get; init; }
    public bool IsActive { get; init; } = true;
    public bool NotSkippable { get; init; }
    [Range(1, 10)] public int Priority { get; init; } = 1;
}

/// <summary>A course as the promo-curation screen lists it, with its slot performance.</summary>
public record PromotedCourseDto(
    Guid Id,
    string Title,
    string Category,
    string CreatorName,
    bool IsPromoted,
    long PromoImpressions,
    long PromoClicks);

// ---- Recommendations ----

/// <summary>
/// A suggested course and, as importantly, why it is being suggested. An unexplained
/// recommendation is indistinguishable from an advert; naming the reason is what makes it
/// read as help.
/// </summary>
public record CourseRecommendationDto(CourseListItemDto Course, string Reason);

/// <summary>One course in the trending row, with how many people it counted.</summary>
public record TrendingCourseDto(CourseListItemDto Course, int Learners);

/// <summary>
/// What the platform is working through. <c>ThisWeek</c> says which question the figures
/// actually answer - a quiet week falls back to all-time enrolments, and the client has
/// to know, because "this week" would otherwise be a claim the numbers do not support.
/// </summary>
public record TrendingDto(IReadOnlyList<TrendingCourseDto> Items, bool ThisWeek);

/// <summary>A catalogue category and how many published courses it holds.</summary>
public record CategoryCountDto(string Name, int Count);
