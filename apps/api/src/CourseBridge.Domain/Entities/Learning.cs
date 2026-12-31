using CourseBridge.Domain.Enums;

namespace CourseBridge.Domain.Entities;

public class Course
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid CreatorId { get; set; }
    public User Creator { get; set; } = null!;
    public string Title { get; set; } = null!;
    public string Slug { get; set; } = null!;
    /// <summary>Rich text, as HTML. Sanitised on the way in.</summary>
    public string Description { get; set; } = null!;

    /// <summary>
    /// <see cref="Description"/> with the markup taken out, kept only so the catalogue can
    /// search it. Searching the HTML directly would match tag names - a student looking for
    /// "code" would get every course whose description happens to contain a code block.
    /// Derived on save; never shown.
    /// </summary>
    public string DescriptionText { get; set; } = string.Empty;

    public string? Summary { get; set; }
    public string? ThumbnailUrl { get; set; }
    public string Category { get; set; } = "General";
    /// <summary>What a student should already know. Empty means none.</summary>
    public ICollection<CoursePrerequisite> Prerequisites { get; set; } = new List<CoursePrerequisite>();
    public bool IsFree { get; set; } = true;
    public decimal Price { get; set; }
    public string Currency { get; set; } = "EUR";
    /// <summary>
    /// Live in the catalogue. A creator cannot set this directly: it follows from review,
    /// so nothing reaches students without having been looked at.
    /// </summary>
    public bool IsPublished { get; set; }

    public CourseReviewStatus ReviewStatus { get; set; } = CourseReviewStatus.Draft;
    public DateTimeOffset? SubmittedForReviewAt { get; set; }

    /// <summary>
    /// How many times a reviewer has sent this course back. Counted here rather than
    /// derived from the notes, because one decision can carry several notes.
    /// </summary>
    public int TimesReturned { get; set; }
    public DateTimeOffset? ReviewedAt { get; set; }
    public Guid? ReviewedById { get; set; }
    public User? ReviewedBy { get; set; }

    /// <summary>
    /// Hand-picked for the promo slot. When any course is flagged, the slot draws only
    /// from those; with none flagged it falls back to the recommender, so the feature
    /// starts working without anyone having to curate anything.
    /// </summary>
    public bool IsPromoted { get; set; }

    /// <summary>Promo slot delivery, counted the same way adverts are.</summary>
    public long PromoImpressions { get; set; }
    public long PromoClicks { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public ICollection<CourseSection> Sections { get; set; } = new List<CourseSection>();
    public ICollection<Lesson> Lessons { get; set; } = new List<Lesson>();
    public ICollection<CourseReviewNote> ReviewNotes { get; set; } = new List<CourseReviewNote>();
    public ICollection<Enrollment> Enrollments { get; set; } = new List<Enrollment>();
    public ICollection<CourseReview> Reviews { get; set; } = new List<CourseReview>();
}

/// <summary>
/// One thing a student should already have under their belt.
///
/// Free text by default, because most prerequisites are not courses - "comfortable with
/// the command line" is a perfectly good entry. <see cref="LinkedCourseId"/> is the
/// optional upgrade: when the prerequisite *is* something taught on the platform, the
/// text becomes a link and a student can go straight there instead of searching for it.
///
/// The text is stored either way rather than read from the linked course, so renaming a
/// course does not silently rewrite another creator's prerequisite, and so the entry
/// still reads correctly if the link is later broken.
/// </summary>
public class CoursePrerequisite
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid CourseId { get; set; }
    public Course Course { get; set; } = null!;

    public string Text { get; set; } = null!;

    /// <summary>The course this points at, when it points at one.</summary>
    public Guid? LinkedCourseId { get; set; }
    public Course? LinkedCourse { get; set; }

    /// <summary>Order as the creator arranged them, 1-based.</summary>
    public int Position { get; set; }
}

/// <summary>
/// A titled run of lessons - "Getting started", "Deployment" - so a long course reads as
/// a handful of parts rather than forty numbered rows.
///
/// Grouping only. The sequence a student moves through stays <see cref="Lesson.Position"/>,
/// renumbered across the whole course whenever sections or assignments change, so there is
/// never a second ordering to disagree with it.
/// </summary>
public class CourseSection
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid CourseId { get; set; }
    public Course Course { get; set; } = null!;
    public string Title { get; set; } = null!;
    /// <summary>Order among the course's sections, 1-based.</summary>
    public int Position { get; set; }

    public ICollection<Lesson> Lessons { get; set; } = new List<Lesson>();
}

public class Lesson
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid CourseId { get; set; }
    public Course Course { get; set; } = null!;
    /// <summary>
    /// Null means ungrouped: a course that never uses sections works unchanged, and so do
    /// the lessons of one that adopts them later but has not filed everything yet. Those
    /// lessons sort after every section.
    /// </summary>
    public Guid? SectionId { get; set; }
    public CourseSection? Section { get; set; }
    public string Title { get; set; } = null!;
    public string? Description { get; set; }
    public int Position { get; set; }
    public string? VideoUrl { get; set; }
    /// <summary>Runtime of the lesson video in seconds; drives progress percentages.</summary>
    public int DurationSeconds { get; set; }
    public bool IsPreview { get; set; }

    // ---- Automatic captions ----
    // State of the speech-recognition job for this lesson's video, if one was asked for.
    // The result lands as an ordinary Captions resource, so nothing downstream needs to
    // know whether a track was generated or uploaded by hand.
    public TranscriptionStatus TranscriptionStatus { get; set; } = TranscriptionStatus.None;
    /// <summary>Why the last attempt failed, for the creator rather than the log.</summary>
    public string? TranscriptionError { get; set; }
    public DateTimeOffset? TranscribedAt { get; set; }
    /// <summary>Attempts so far, so a permanently broken video stops costing money.</summary>
    public int TranscriptionAttempts { get; set; }

    public ICollection<LessonResource> Resources { get; set; } = new List<LessonResource>();
}

public class LessonResource
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid LessonId { get; set; }
    public Lesson Lesson { get; set; } = null!;
    public LessonResourceKind Kind { get; set; }
    public string Title { get; set; } = null!;
    public string Url { get; set; } = null!;
    public long SizeBytes { get; set; }
}

/// <summary>
/// One student's note against a moment in a lesson.
///
/// Keyed on the user and the lesson rather than on the enrolment: notes are the student's
/// own study material, and dropping a course and taking it again should not quietly throw
/// them away. Access is still checked against the enrolment at read time.
/// </summary>
public class LessonNote
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;
    public Guid LessonId { get; set; }
    public Lesson Lesson { get; set; } = null!;

    /// <summary>Where in the lesson it was taken, in seconds. Clicking the note seeks here.</summary>
    public int Seconds { get; set; }
    public string Body { get; set; } = null!;

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? UpdatedAt { get; set; }
}

/// <summary>
/// A code a student can type at enrolment to pay less.
///
/// Scoped to one course when <see cref="CourseId"/> is set and to the whole catalogue
/// when it is not, which covers both "20% off this diploma" and a platform-wide campaign
/// without two kinds of code.
/// </summary>
public class DiscountCode
{
    public Guid Id { get; set; } = Guid.NewGuid();

    /// <summary>Compared case-insensitively; stored upper-cased so the index is exact.</summary>
    public string Code { get; set; } = null!;
    /// <summary>Shown to the student when the code lands, so they know what they applied.</summary>
    public string Label { get; set; } = null!;

    public DiscountKind Kind { get; set; } = DiscountKind.Percentage;
    /// <summary>Percent off (1-100), or a flat sum in the course's currency.</summary>
    public decimal Value { get; set; }

    /// <summary>Null means every course.</summary>
    public Guid? CourseId { get; set; }
    public Course? Course { get; set; }

    public DateTimeOffset? StartsAt { get; set; }
    public DateTimeOffset? EndsAt { get; set; }

    /// <summary>Total redemptions allowed. Zero means no limit.</summary>
    public int MaxRedemptions { get; set; }
    public int Redemptions { get; set; }

    public bool IsActive { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    /// <summary>
    /// Whether the code may be used at all right now, before any course is considered.
    /// Kept beside the data rather than in a controller, because enrolment and the
    /// preview endpoint must never disagree about what "valid" means.
    /// </summary>
    public bool IsLive(DateTimeOffset now) =>
        IsActive
        && (StartsAt is null || StartsAt <= now)
        && (EndsAt is null || EndsAt >= now)
        && (MaxRedemptions == 0 || Redemptions < MaxRedemptions);

    /// <summary>What this takes off a price, never more than the price itself.</summary>
    public decimal AmountOff(decimal price) => Kind switch
    {
        DiscountKind.Percentage => Math.Round(price * Math.Clamp(Value, 0, 100) / 100m, 2),
        DiscountKind.FixedAmount => Math.Min(Math.Max(Value, 0), price),
        _ => 0m,
    };
}

public class Enrollment
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid StudentId { get; set; }
    public User Student { get; set; } = null!;
    public Guid CourseId { get; set; }
    public Course Course { get; set; } = null!;
    public DateTimeOffset EnrolledAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? CompletedAt { get; set; }
    public decimal AmountPaid { get; set; }

    /// <summary>
    /// The platform's cut of <see cref="AmountPaid"/>, and the creator's share of it.
    /// Both snapshotted at purchase, like the amount itself - changing the commission rate
    /// must not rewrite what a creator already earned.
    /// </summary>
    public decimal PlatformFee { get; set; }
    public decimal CreatorEarnings { get; set; }

    /// <summary>The code used, if any, and what it took off - both snapshotted, so
    /// editing or deleting a code later cannot rewrite history.</summary>
    public Guid? DiscountCodeId { get; set; }
    public DiscountCode? DiscountCode { get; set; }
    public string? DiscountCodeUsed { get; set; }
    public decimal DiscountAmount { get; set; }

    /// <summary>
    /// The Stripe Checkout session that paid for this, when one did. Free courses and
    /// fully-discounted ones have none. Kept for reconciliation, and as the idempotency
    /// key if a webhook is delivered twice.
    /// </summary>
    public string? PaymentReference { get; set; }
    public DateTimeOffset? PaidAt { get; set; }

    public ICollection<LessonProgress> Progress { get; set; } = new List<LessonProgress>();
}

public class LessonProgress
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid EnrollmentId { get; set; }
    public Enrollment Enrollment { get; set; } = null!;
    public Guid LessonId { get; set; }
    public Lesson Lesson { get; set; } = null!;
    /// <summary>Furthest playback position reached, in seconds.</summary>
    public int SecondsWatched { get; set; }
    public bool Completed { get; set; }
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? CompletedAt { get; set; }
}

/// <summary>
/// A student's rating and written review of a course they enrolled in.
/// One per student per course; editing replaces the existing row.
/// </summary>
public class CourseReview
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid CourseId { get; set; }
    public Course Course { get; set; } = null!;
    public Guid StudentId { get; set; }
    public User Student { get; set; } = null!;
    /// <summary>Whole stars, 1 to 5.</summary>
    public int Rating { get; set; }
    public string? Body { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? UpdatedAt { get; set; }

    // ---- Creator reply ----
    // At most one public response per review, written by the course's creator (or an admin).
    // Kept on the review rather than a separate table: it is a 1:0..1 relationship and is
    // always read alongside its parent.
    public string? ReplyBody { get; set; }
    public Guid? ReplyAuthorId { get; set; }
    public User? ReplyAuthor { get; set; }
    public DateTimeOffset? RepliedAt { get; set; }
    public DateTimeOffset? ReplyUpdatedAt { get; set; }
}


/// <summary>
/// A reviewer's note on a course, or on one lesson within it. Kept as a thread rather than
/// a single overwritten field, so a creator can see what was asked for across resubmissions.
/// </summary>
public class CourseReviewNote
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid CourseId { get; set; }
    public Course Course { get; set; } = null!;

    /// <summary>The lesson this is about, or null for a note on the course as a whole.</summary>
    public Guid? LessonId { get; set; }
    public Lesson? Lesson { get; set; }

    public string Body { get; set; } = null!;

    /// <summary>The decision this note accompanied, so the thread reads as a history.</summary>
    public CourseReviewStatus Decision { get; set; }

    public Guid? AuthorId { get; set; }
    public User? Author { get; set; }
    /// <summary>Copied in, so feedback survives the reviewer's account being removed.</summary>
    public string AuthorName { get; set; } = null!;

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>
/// How many seconds of video a person actually watched on one day.
///
/// This cannot be derived from <see cref="LessonProgress.SecondsWatched"/>, which holds the
/// furthest point reached in a lesson rather than time spent - summing it answers "how much
/// distinct content have they seen", never "how long did they watch this month". Re-watching
/// adds nothing to it, and a lesson begun in one month and finished in the next would count
/// entirely towards whichever month it was last touched.
///
/// So the increment is accumulated here as it happens. One row per person per day keeps it
/// small, makes a month a range scan, and leaves the door open for streaks later.
/// </summary>
public class DailyWatch
{
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;

    /// <summary>UTC date. Day granularity is enough and keeps the table tiny.</summary>
    public DateOnly Day { get; set; }

    /// <summary>
    /// Which course the time went into. Kept on the row rather than derived later, because
    /// a course can change category and the chart should still show where the time went
    /// at the time - and because an enrolment can be dropped without losing the history.
    /// </summary>
    public Guid CourseId { get; set; }
    public Course Course { get; set; } = null!;

    public int Seconds { get; set; }
}

/// <summary>
/// A video advert booked by an administrator, shown around lessons.
///
/// Distinct from a course promo, which is the platform advertising its own catalogue:
/// this is third-party creative with a booking window, and it is only ever served to
/// viewers inside that window.
/// </summary>
public class Advert
{
    public Guid Id { get; set; } = Guid.NewGuid();

    /// <summary>Internal name for the booking, e.g. "Coca-Cola summer". Not shown to viewers.</summary>
    public string Title { get; set; } = null!;

    /// <summary>Who the advert is for. Shown to viewers, so they know it is an advert.</summary>
    public string Advertiser { get; set; } = null!;

    public string VideoUrl { get; set; } = null!;
    public int DurationSeconds { get; set; }

    /// <summary>Where "Learn more" goes. Null means the advert is not clickable.</summary>
    public string? ClickThroughUrl { get; set; }

    /// <summary>The booking window. Inclusive of the start, exclusive of the end.</summary>
    public DateTimeOffset StartsAt { get; set; }
    public DateTimeOffset EndsAt { get; set; }

    /// <summary>
    /// A manual switch independent of the dates, so a booking can be pulled immediately
    /// without destroying the record of when it was meant to run.
    /// </summary>
    public bool IsActive { get; set; } = true;

    /// <summary>
    /// When true the viewer must watch this one to the end - no skip control appears.
    /// Per advert rather than a platform setting: it is a property of what was sold.
    /// </summary>
    public bool NotSkippable { get; set; }

    /// <summary>
    /// How much of the rotation this advert takes. Selection is random among everything
    /// live, weighted by this, so a 3 is drawn three times as often as a 1. Deliberately
    /// a share rather than an order: a strict ranking would mean the top booking takes
    /// every slot and nothing else ever runs.
    /// </summary>
    public int Priority { get; set; } = 1;

    /// <summary>
    /// Counters rather than a row per view. An impression table would answer questions
    /// nobody here is asking yet, and would grow by one row per lesson start.
    /// </summary>
    public long Impressions { get; set; }
    public long Clicks { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public Guid? CreatedById { get; set; }
    public User? CreatedBy { get; set; }

    /// <summary>Whether this advert may be served right now.</summary>
    public bool IsLive(DateTimeOffset now) => IsActive && StartsAt <= now && EndsAt > now;
}
