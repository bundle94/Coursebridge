namespace CourseBridge.Domain.Enums;

public enum UserRole
{
    Student = 1,
    Creator = 2,
    Admin = 3
}

public enum SubscriptionTier
{
    Free = 1,
    Pro = 2,
    Ultimate = 3
}

public enum SubscriptionStatus
{
    Active = 1,
    Cancelled = 2,
    Expired = 3
}

/// <summary>
/// Fine-grained capabilities. A permission is granted to a user when it is attached to
/// their role, OR to the subscription tier they currently hold for that role.
/// </summary>
public enum Permission
{
    // Baseline - every authenticated user
    ViewCourseCatalog = 1,
    EnrollInFreeCourse = 2,
    EnrollInPaidCourse = 3,
    TrackOwnProgress = 4,
    ReviewEnrolledCourse = 5,

    // Student, subscription gated
    ChatWithEnrolledCreator = 10,   // Pro
    VideoCallEnrolledCreator = 11,  // Ultimate
    SendVoiceNote = 12,             // Ultimate
    JoinLiveClass = 13,             // Pro

    // Creator
    CreateCourse = 20,
    ManageOwnCourses = 21,
    ViewOwnAnalytics = 22,
    RespondToReviews = 26,
    HostLiveClass = 23,             // Pro
    ChatWithEnrolledStudents = 24,  // Pro
    VideoCallStudents = 25,         // Ultimate

    // Admin
    ManageUsers = 40,
    ManageAllCourses = 41,
    ModerateCourses = 44,
    ManageSubscriptions = 42,
    ViewPlatformAnalytics = 43
}

public enum OtpPurpose
{
    Registration = 1,
    PasswordReset = 2,
    EmailChange = 3
}

/// <summary>How a student's name appears on the reviews they write.</summary>
public enum ReviewVisibility
{
    FullName = 1,
    Initials = 2,
    Anonymous = 3
}

public enum LessonResourceKind
{
    Video = 1,
    Pdf = 2,
    Attachment = 3
}

public enum ChatMessageKind
{
    Text = 1,
    VoiceNote = 2,
    System = 3,
    Image = 4,
    File = 5
}

/// <summary>
/// Direct is the original two-person conversation. CourseGroup is one channel per course,
/// whose membership is the enrolment list rather than a stored set of participants - so
/// enrolling joins it and nothing has to be kept in step by hand.
/// </summary>
public enum ChatThreadKind
{
    Direct = 1,
    CourseGroup = 2
}

public enum LiveClassStatus
{
    Scheduled = 1,
    Live = 2,
    Ended = 3,
    Cancelled = 4
}

public enum ConfigArea
{
    Permission = 1,
    Setting = 2,
    PlanPrice = 3,
    Category = 4
}

/// <summary>Where a course sits in the publishing review workflow.</summary>
public enum CourseReviewStatus
{
    /// <summary>Being written. Not visible to anyone but its creator.</summary>
    Draft = 1,
    /// <summary>Submitted by the creator and waiting for an administrator.</summary>
    PendingReview = 2,
    /// <summary>Cleared for publication.</summary>
    Approved = 3,
    /// <summary>Sent back with feedback; the creator can fix it and resubmit.</summary>
    ChangesRequested = 4,
    /// <summary>Refused. The creator may still edit and resubmit.</summary>
    Rejected = 5
}

// ---- Profile details ----
// Collected for analytics, so every one of these is a closed list. Free text would make
// the segments unusable: "UK", "U.K." and "United Kingdom" are three countries to a
// GROUP BY, and no amount of charting fixes that afterwards.

/// <summary>
/// Age as a band rather than a date of birth. The segmentation value is identical, the
/// field is far less sensitive, and it avoids holding an exact birth date for a minor
/// who signed up without anyone asking their age.
/// </summary>
public enum AgeBand
{
    Under18 = 1,
    From18To24 = 2,
    From25To34 = 3,
    From35To44 = 4,
    From45To54 = 5,
    From55Plus = 6,
    PreferNotToSay = 7,
}

public enum Gender
{
    Woman = 1,
    Man = 2,
    NonBinary = 3,
    SelfDescribed = 4,
    PreferNotToSay = 5,
}

/// <summary>Why someone is here. Segmenting completion rates by this is the point.</summary>
public enum LearningGoal
{
    CareerChange = 1,
    Promotion = 2,
    KeepSkillsCurrent = 3,
    Hobby = 4,
    AcademicStudy = 5,
    TeamTraining = 6,
}

public enum ExperienceLevel
{
    Beginner = 1,
    Intermediate = 2,
    Advanced = 3,
}

/// <summary>Where they came from. The one marketing always wants and nobody records early.</summary>
public enum AcquisitionChannel
{
    SearchEngine = 1,
    SocialMedia = 2,
    FriendOrColleague = 3,
    Employer = 4,
    OnlineAdvert = 5,
    BlogOrPodcast = 6,
    Other = 7,
}

/// <summary>What a creator wants out of the platform. Used to spot who to onboard by hand.</summary>
public enum CreatorMotivation
{
    EarnIncome = 1,
    BuildAudience = 2,
    PromoteMyBusiness = 3,
    ShareExpertise = 4,
    TrainMyTeam = 5,
}

/// <summary>Audience a creator already has elsewhere, as a band.</summary>
public enum AudienceSize
{
    None = 1,
    Under1k = 2,
    From1kTo10k = 3,
    From10kTo100k = 4,
    Over100k = 5,
}

// ---- Reporting ----

/// <summary>What a report points at. Stored alongside a bare id rather than four nullable
/// foreign keys, so adding a reportable thing later does not mean another column.</summary>
public enum ReportTarget
{
    Course = 1,
    Review = 2,
    Message = 3,
    User = 4,
}

public enum ReportReason
{
    Spam = 1,
    Misleading = 2,
    OffensiveContent = 3,
    Harassment = 4,
    Copyright = 5,
    SexualContent = 6,
    Violence = 7,
    Other = 8,
}

public enum ReportStatus
{
    Open = 1,
    /// <summary>Looked at and judged not to need anything.</summary>
    Dismissed = 2,
    /// <summary>Looked at and something was done - the note says what.</summary>
    ActionTaken = 3,
}
