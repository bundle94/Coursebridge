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
    IReadOnlyList<string> Prerequisites,
    bool IsFree,
    decimal Price,
    string Currency,
    bool IsPublished,
    CreatorSummaryDto Creator,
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

public record LessonDto(
    Guid Id,
    string Title,
    string? Description,
    int Position,
    string? VideoUrl,
    int DurationSeconds,
    bool IsPreview,
    IReadOnlyList<LessonResourceDto> Resources,
    LessonProgressDto? Progress);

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
    public List<string> Prerequisites { get; init; } = new();
    public bool IsFree { get; init; } = true;
    [Range(0, 100000)] public decimal Price { get; init; }
    [MaxLength(3)] public string Currency { get; init; } = "EUR";
    public bool IsPublished { get; init; }
}

public record UpsertLessonRequest
{
    [Required, MaxLength(200)] public string Title { get; init; } = null!;
    [MaxLength(4000)] public string? Description { get; init; }
    public int Position { get; init; }
    public string? VideoUrl { get; init; }
    [Range(0, 86400)] public int DurationSeconds { get; init; }
    public bool IsPreview { get; init; }
    public List<AddResourceRequest> Resources { get; init; } = new();
}

public record AddResourceRequest
{
    [Required] public LessonResourceKind Kind { get; init; }
    [Required, MaxLength(200)] public string Title { get; init; } = null!;
    [Required, MaxLength(1000)] public string Url { get; init; } = null!;
    public long SizeBytes { get; init; }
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
    IReadOnlyList<string> Prerequisites, bool IsFree, decimal Price, string Currency,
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
    DateTimeOffset? LastWatchedAt);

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
