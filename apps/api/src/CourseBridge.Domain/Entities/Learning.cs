using CourseBridge.Domain.Enums;

namespace CourseBridge.Domain.Entities;

public class Course
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid CreatorId { get; set; }
    public User Creator { get; set; } = null!;
    public string Title { get; set; } = null!;
    public string Slug { get; set; } = null!;
    public string Description { get; set; } = null!;
    public string? Summary { get; set; }
    public string? ThumbnailUrl { get; set; }
    public string Category { get; set; } = "General";
    /// <summary>Free-text prerequisites, one per entry. Empty means none.</summary>
    public List<string> Prerequisites { get; set; } = new();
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

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public ICollection<Lesson> Lessons { get; set; } = new List<Lesson>();
    public ICollection<CourseReviewNote> ReviewNotes { get; set; } = new List<CourseReviewNote>();
    public ICollection<Enrollment> Enrollments { get; set; } = new List<Enrollment>();
    public ICollection<CourseReview> Reviews { get; set; } = new List<CourseReview>();
}

public class Lesson
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid CourseId { get; set; }
    public Course Course { get; set; } = null!;
    public string Title { get; set; } = null!;
    public string? Description { get; set; }
    public int Position { get; set; }
    public string? VideoUrl { get; set; }
    /// <summary>Runtime of the lesson video in seconds; drives progress percentages.</summary>
    public int DurationSeconds { get; set; }
    public bool IsPreview { get; set; }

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
