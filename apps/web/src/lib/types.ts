export type UserRole = 'Student' | 'Creator' | 'Admin'
export type SubscriptionTier = 'Free' | 'Pro' | 'Ultimate'
export type SubscriptionStatus = 'Active' | 'Cancelled' | 'Expired'
export type LessonResourceKind = 'Video' | 'Pdf' | 'Attachment' | 'Captions'

/** How far automatic captioning has got for a lesson. Only shown to its creator. */
export type TranscriptionStatus = 'None' | 'Queued' | 'Running' | 'Ready' | 'Failed'
export type ChatMessageKind = 'Text' | 'VoiceNote' | 'System' | 'Image' | 'File'
export type LiveClassStatus = 'Scheduled' | 'Live' | 'Ended' | 'Cancelled'
export type CourseReviewStatus = 'Draft' | 'PendingReview' | 'Approved' | 'ChangesRequested' | 'Rejected'

/** Mirrors CourseBridge.Domain.Enums.Permission. */
export type Permission =
  | 'ViewCourseCatalog'
  | 'EnrollInFreeCourse'
  | 'EnrollInPaidCourse'
  | 'TrackOwnProgress'
  | 'ReviewEnrolledCourse'
  | 'ChatWithEnrolledCreator'
  | 'VideoCallEnrolledCreator'
  | 'SendVoiceNote'
  | 'JoinLiveClass'
  | 'CreateCourse'
  | 'ManageOwnCourses'
  | 'ViewOwnAnalytics'
  | 'RespondToReviews'
  | 'HostLiveClass'
  | 'ChatWithEnrolledStudents'
  | 'VideoCallStudents'
  | 'ManageUsers'
  | 'ManageAllCourses'
  | 'ModerateCourses'
  | 'ManageSubscriptions'
  | 'ViewPlatformAnalytics'

export interface UserProfile {
  id: string
  email: string
  firstName: string
  lastName: string
  fullName: string
  phoneNumber?: string | null
  avatarUrl?: string | null
  headline?: string | null
  role: UserRole
  tier: SubscriptionTier
  permissions: Permission[]
  createdAt: string
}

export interface AuthResponse {
  accessToken: string
  accessTokenExpiresAt: string
  user: UserProfile
}

export interface CreatorSummary {
  id: string
  fullName: string
  avatarUrl?: string | null
  headline?: string | null
  /** False when this creator has turned direct messages off in their settings. */
  availableForMessages: boolean
}

// ---------------------------------------------------------------- settings

export type ReviewVisibility = 'FullName' | 'Initials' | 'Anonymous'

export interface UserPreferences {
  timeZoneId: string
  reviewVisibility: ReviewVisibility
  showProfilePublicly: boolean
  availableForMessages: boolean
  notifyDesktopCalls: boolean
  emailOnNewMessage: boolean
  emailOnCourseDecision: boolean
  emailOnNewCourseReview: boolean
  emailOnLiveClassScheduled: boolean
  playbackSpeed: number
  autoplayNextLesson: boolean
  soundOnNewMessage: boolean
}

export interface PasswordResetStarted {
  requestId: string
  expiresInSeconds: number
  /** Only present in development, and only for an address that has an account. */
  devOtp?: string | null
}

export interface EmailChangeStarted {
  requestId: string
  newEmail: string
  expiresInSeconds: number
  /** Only present in development, where mail is logged rather than sent. */
  devOtp?: string | null
}

export interface CourseListItem {
  id: string
  title: string
  slug: string
  summary?: string | null
  thumbnailUrl?: string | null
  category: string
  isFree: boolean
  price: number
  currency: string
  isPublished: boolean
  reviewStatus: CourseReviewStatus
  lessonCount: number
  enrollmentCount: number
  totalDurationSeconds: number
  averageRating?: number | null
  reviewCount: number
  creator: CreatorSummary
  /** When the course was created, so "new in the catalogue" can be ordered and dated. */
  createdAt: string
  /** A few enrolled students, for the stacked faces. Empty where the screen does not show them. */
  enrolledPreview: Participant[]
}

export interface LessonResource {
  id: string
  kind: LessonResourceKind
  title: string
  url: string
  sizeBytes: number
}

export interface LessonProgress {
  secondsWatched: number
  completed: boolean
  updatedAt: string
}

/**
 * One prerequisite. `slug` is present only when the entry points at a course that is
 * still live, so the UI can link it; otherwise the text stands on its own.
 */
/** A student's own note against a moment in a lesson. */
export interface LessonNote {
  id: string
  seconds: number
  body: string
  createdAt: string
  updatedAt?: string | null
}

export type DiscountKind = 'Percentage' | 'FixedAmount'

/** What enrolling would cost, with a code applied if one was accepted. */
/** Where to send the browser to pay, or confirmation that nothing was owed. */
export interface CheckoutSession {
  url?: string | null
  enrolled: boolean
  nextLessonId?: string | null
}

export interface EnrolmentQuote {
  courseId: string
  title: string
  summary?: string | null
  thumbnailUrl?: string | null
  category: string
  lessonCount: number
  totalDurationSeconds: number
  creator: CreatorSummary
  isFree: boolean
  currency: string
  /** List price, before any code. */
  price: number
  /** What this student would actually pay. */
  total: number
  discountAmount: number
  appliedCode?: string | null
  discountLabel?: string | null
  /** Set when a code was sent and refused. */
  codeError?: string | null
}

export interface DiscountCode {
  id: string
  code: string
  label: string
  kind: DiscountKind
  value: number
  courseId?: string | null
  courseTitle?: string | null
  startsAt?: string | null
  endsAt?: string | null
  maxRedemptions: number
  redemptions: number
  isActive: boolean
  isLive: boolean
}

export interface Prerequisite {
  text: string
  courseId?: string | null
  slug?: string | null
}

/** A course as a typeahead row: enough to show it and build a link. */
export interface CourseOption {
  id: string
  title: string
  slug: string
  category: string
}

/** A titled run of lessons. Grouping only - `Lesson.position` is still the sequence. */
export interface CourseSection {
  id: string
  title: string
  position: number
}

export interface Lesson {
  id: string
  /** The section this lesson sits under, or null when it is ungrouped. */
  sectionId?: string | null
  title: string
  description?: string | null
  position: number
  videoUrl?: string | null
  durationSeconds: number
  isPreview: boolean
  resources: LessonResource[]
  progress?: LessonProgress | null
  transcriptionStatus?: TranscriptionStatus
  transcriptionError?: string | null
}

export interface EnrollmentState {
  enrollmentId: string
  enrolledAt: string
  completedAt?: string | null
  lessonsCompleted: number
  lessonTotal: number
  percentComplete: number
  nextLessonId?: string | null
}

export interface CourseDetail {
  id: string
  title: string
  slug: string
  description: string
  summary?: string | null
  thumbnailUrl?: string | null
  category: string
  prerequisites: Prerequisite[]
  isFree: boolean
  price: number
  currency: string
  isPublished: boolean
  creator: CreatorSummary
  /** Section headings in order. Empty for a course that does not group its lessons. */
  sections: CourseSection[]
  lessons: Lesson[]
  enrollmentCount: number
  /** A few enrolled students, for the stacked faces on the header. */
  enrolledPreview: Participant[]
  enrollment?: EnrollmentState | null
  rating: RatingSummary
  myReview?: CourseReview | null
  reviewStatus: CourseReviewStatus
  submittedForReviewAt?: string | null
  /** Reviewer feedback; only populated for the course's own creator or an admin. */
  reviewNotes: ReviewNote[]
}

export interface ReviewNote {
  id: string
  lessonId?: string | null
  lessonTitle?: string | null
  body: string
  decision: CourseReviewStatus
  authorName: string
  createdAt: string
}

export interface ModerationQueueItem {
  id: string
  title: string
  slug: string
  category: string
  creator: CreatorSummary
  lessonCount: number
  totalDurationSeconds: number
  isFree: boolean
  price: number
  reviewStatus: CourseReviewStatus
  submittedForReviewAt?: string | null
  timesReturned: number
  /** True when this has been reviewed before — an edit, not a first look. */
  reviewedBefore: boolean
}

export interface ModerationDetail {
  id: string
  title: string
  slug: string
  description: string
  summary?: string | null
  category: string
  prerequisites: Prerequisite[]
  isFree: boolean
  price: number
  currency: string
  creator: CreatorSummary
  reviewStatus: CourseReviewStatus
  submittedForReviewAt?: string | null
  reviewedAt?: string | null
  reviewedBy?: string | null
  lessons: Lesson[]
  notes: ReviewNote[]
}

export interface RatingSummary {
  average?: number | null
  count: number
  /** Star value (1-5) to the number of reviews that gave it. */
  distribution: Record<string, number>
}

export interface CourseReview {
  id: string
  courseId: string
  studentId: string
  studentName: string
  studentAvatarUrl?: string | null
  rating: number
  body?: string | null
  createdAt: string
  updatedAt?: string | null
  isMine: boolean
  reply?: ReviewReply | null
}

export interface ReviewReply {
  body: string
  authorId?: string | null
  authorName: string
  authorAvatarUrl?: string | null
  repliedAt: string
  updatedAt?: string | null
}

export interface ReviewList {
  summary: RatingSummary
  items: CourseReview[]
  total: number
  myReview?: CourseReview | null
}

export interface EnrolledCourse {
  course: CourseListItem
  state: EnrollmentState
  /** Title of the next unfinished lesson, so a card can name it. */
  nextLessonTitle?: string | null
  /** Last time any lesson in this course was watched. Null if never opened. */
  lastWatchedAt?: string | null
  /** Runtime of the lessons still unwatched, summed from the lessons themselves. */
  remainingSeconds: number
}

export type EnrolmentSort = 'LastWatched' | 'RecentlyEnrolled' | 'Title' | 'Progress'
export type EnrolmentFilter = 'All' | 'InProgress' | 'Completed'

/** One day of the current week, for the activity strip. */
export interface LearningDay {
  /** ISO date (yyyy-mm-dd). */
  date: string
  active: boolean
  isToday: boolean
}

export interface LearningWeek {
  days: LearningDay[]
  activeDays: number
}

export interface EnrolmentCounts {
  all: number
  inProgress: number
  completed: number
}

export interface MyLearning {
  items: EnrolledCourse[]
  total: number
  page: number
  pageSize: number
  counts: EnrolmentCounts
}

export interface LearningStats {
  secondsThisMonth: number
  secondsAllTime: number
  activeDaysThisMonth: number
  lessonsCompleted: number
  coursesCompleted: number
  /** When watch-time recording began; null before anything was watched. */
  trackingSince?: string | null
}

/** The range dropdown over the watch-time chart. */
export type WatchRange = 'Week' | 'Month' | 'Year'

export interface WatchSeriesEntry {
  category: string
  /** Seconds per bucket, aligned to WatchSeries.labels. */
  seconds: number[]
}

export interface WatchSeries {
  labels: string[]
  series: WatchSeriesEntry[]
  totalSeconds: number
}

export interface ChatThread {
  id: string
  /** Null for an admin direct message, which has no course behind it. */
  courseId?: string | null
  courseTitle: string
  counterpartId: string
  counterpartName: string
  counterpartAvatarUrl?: string | null
  counterpartRole: UserRole
  lastMessagePreview?: string | null
  lastMessageAt: string
  unreadCount: number
  kind: ChatThreadKind
  /** How many people a course group reaches. Zero on a direct thread. */
  memberCount: number
  /** True when you have blocked the other person in a direct thread. */
  counterpartBlocked: boolean
}

export type ChatThreadKind = 'Direct' | 'CourseGroup'

export interface MessageSearchHit {
  messageId: string
  threadId: string
  threadLabel: string
  senderId: string
  senderName: string
  snippet: string
  sentAt: string
}

export interface BlockedUser {
  userId: string
  fullName: string
  avatarUrl?: string | null
  blockedAt: string
}

export interface ChatMessage {
  id: string
  threadId: string
  senderId: string
  senderName: string
  senderAvatarUrl?: string | null
  kind: ChatMessageKind
  body?: string | null
  mediaUrl?: string | null
  mediaDurationSeconds?: number | null
  sentAt: string
  readAt?: string | null
  mediaName?: string | null
  mediaSizeBytes?: number | null
  /** Removed by its sender: body and media come back empty. */
  deleted: boolean
  replyToId?: string | null
  replyToSenderName?: string | null
  replyToPreview?: string | null
}

export interface Participant {
  userId: string
  fullName: string
  avatarUrl?: string | null
  joinedAt: string
}

export interface LiveClass {
  id: string
  courseId: string
  courseTitle: string
  hostId: string
  hostName: string
  hostAvatarUrl?: string | null
  title: string
  description?: string | null
  scheduledFor: string
  durationMinutes: number
  status: LiveClassStatus
  presentParticipants: Participant[]
}

export interface Plan {
  tier: SubscriptionTier
  name: string
  monthlyPrice: number
  currency: string
  highlights: string[]
}

export interface PagedResult<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}

export interface PlatformStats {
  totalUsers: number
  students: number
  creators: number
  admins: number
  publishedCourses: number
  enrollments: number
  activeProSubs: number
  activeUltimateSubs: number
  grossRevenue: number
  proMonthlyRevenue: number
  ultimateMonthlyRevenue: number
  currency: string
}

export interface DirectoryEntry {
  id: string
  fullName: string
  email: string
  avatarUrl?: string | null
  role: UserRole
}

export interface AdminUser {
  id: string
  email: string
  fullName: string
  avatarUrl?: string | null
  role: UserRole
  tier: SubscriptionTier
  isActive: boolean
  emailVerified: boolean
  createdAt: string
  lastLoginAt?: string | null
}

export interface ApiError {
  code: string
  message: string
}

export interface DeactivationImpact {
  publishedCourses: number
  enrolledStudents: number
  activeEnrollments: number
  isLastAdmin: boolean
}

export type SignupRange = 'week' | 'month' | 'year'

export interface SignupPoint {
  label: string
  start: string
  users: number
  enrollments: number
}

export interface SignupSeries {
  range: SignupRange
  points: SignupPoint[]
  totalUsers: number
  totalEnrollments: number
  /** Role split of the accounts registered inside the same window. */
  students: number
  creators: number
  admins: number
}

export interface AdminPlan {
  tier: SubscriptionTier
  name: string
  monthlyPrice: number
  currency: string
  highlights: string[]
  activeSubscribers: number
  monthlyRevenue: number
  updatedAt: string
  updatedBy?: string | null
  /** False for Free, whose price is fixed at zero. */
  editable: boolean
}

// ---- Platform configuration ----

export interface PermissionRow {
  role: UserRole
  permission: Permission
  label: string
  group: string
  minimumTier: SubscriptionTier
}

export interface PermissionCatalogueEntry {
  permission: Permission
  group: string
  label: string
}

export interface PlatformSetting {
  key: string
  group: string
  label: string
  description: string
  kind: 'Integer' | 'Decimal' | 'Percent' | 'Bytes' | 'Minutes' | 'Toggle'
  value: number
  default: number
  min: number
  max: number
  unit?: string | null
  updatedAt?: string | null
  updatedBy?: string | null
  /** Key of a toggle this setting only applies under; hidden while that toggle is off. */
  dependsOn?: string | null
}

export interface Category {
  id: number
  name: string
  slug: string
  position: number
  isActive: boolean
  courseCount: number
}

export type ConfigArea = 'Permission' | 'Setting' | 'PlanPrice' | 'Category'

export interface ConfigChange {
  id: string
  area: ConfigArea
  key: string
  label: string
  oldValue?: string | null
  newValue: string
  changedBy: string
  changedAt: string
}

// ---------------------------------------------------------------- profile details

export type AgeBand =
  | 'Under18' | 'From18To24' | 'From25To34' | 'From35To44' | 'From45To54'
  | 'From55Plus' | 'PreferNotToSay'

export type Gender = 'Woman' | 'Man' | 'NonBinary' | 'SelfDescribed' | 'PreferNotToSay'

export type LearningGoal =
  | 'CareerChange' | 'Promotion' | 'KeepSkillsCurrent' | 'Hobby'
  | 'AcademicStudy' | 'TeamTraining'

export type ExperienceLevel = 'Beginner' | 'Intermediate' | 'Advanced'

export type AcquisitionChannel =
  | 'SearchEngine' | 'SocialMedia' | 'FriendOrColleague' | 'Employer'
  | 'OnlineAdvert' | 'BlogOrPodcast' | 'Other'

export type CreatorMotivation =
  | 'EarnIncome' | 'BuildAudience' | 'PromoteMyBusiness' | 'ShareExpertise' | 'TrainMyTeam'

export type AudienceSize = 'None' | 'Under1k' | 'From1kTo10k' | 'From10kTo100k' | 'Over100k'

export interface ProfileDetails {
  countryCode?: string | null
  city?: string | null
  preferredLanguage?: string | null
  ageBand?: AgeBand | null
  gender?: Gender | null
  genderSelfDescribed?: string | null
  primaryGoal?: LearningGoal | null
  experienceLevel?: ExperienceLevel | null
  jobRole?: string | null
  industry?: string | null
  heardAboutUs?: AcquisitionChannel | null
  yearsTeaching?: number | null
  existingAudience?: AudienceSize | null
  motivation?: CreatorMotivation | null
  organisation?: string | null
  categoryIds: number[]
  completedAt?: string | null
}

export interface Country {
  code: string
  name: string
}

export interface ProfileDetailsForm {
  /** True when the platform asks for these and this person has not answered yet. */
  required: boolean
  /** Whether the prompt may be closed without answering. */
  dismissible: boolean
  details: ProfileDetails
  countries: Country[]
  categories: Category[]
}

// ---------------------------------------------------------------- admin: money & moderation

export interface CreatorPayout {
  creatorId: string
  fullName: string
  avatarUrl?: string | null
  email: string
  paidEnrolments: number
  grossSales: number
  platformFee: number
  earnings: number
  currency: string
  lastSaleAt?: string | null
  /** Paid plus in flight - what has already been committed to this creator. */
  paidOut: number
  /** Earnings minus paidOut, floored at zero. */
  outstanding: number
  inFlight: number
  lastPaidAt?: string | null
}

export type PayoutStatus = 'Pending' | 'Paid' | 'Failed'

/** One recorded transfer, from a creator's payment history. */
export interface PayoutRecord {
  id: string
  creatorId: string
  amount: number
  currency: string
  status: PayoutStatus
  reference?: string | null
  note?: string | null
  createdAt: string
  paidAt?: string | null
  recordedByName?: string | null
}

/** One successful Stripe payment, for the admin transaction log. */
export interface PaymentLogEntry {
  reference: string
  paidAt: string
  amount: number
  currency: string
  payerId: string
  payerName: string
  payerAvatarUrl?: string | null
  payerEmail: string
  courseId: string
  courseTitle: string
  discountCodeUsed?: string | null
  discountAmount: number
}

/** A payout in the platform-wide history, which spans creators. */
export interface PayoutHistoryEntry extends PayoutRecord {
  creatorName: string
  creatorAvatarUrl?: string | null
}

export interface PayoutSummary {
  grossSales: number
  platformFee: number
  creatorEarnings: number
  paidEnrolments: number
  currency: string
  totalPaidOut: number
  totalOutstanding: number
  /** Creators with money owed. What the navigation badge counts. */
  awaitingPayout: number
  creators: CreatorPayout[]
}

export interface AdminReview {
  id: string
  courseId: string
  courseTitle: string
  studentId: string
  studentName: string
  studentAvatarUrl?: string | null
  rating: number
  body?: string | null
  reply?: string | null
  createdAt: string
  updatedAt?: string | null
}

export interface AdminEnrolment {
  courseId: string
  courseTitle: string
  enrolledAt: string
  percentComplete: number
  amountPaid: number
}

export interface AdminAuthoredCourse {
  courseId: string
  title: string
  isPublished: boolean
  enrolments: number
  earnings: number
}

export interface AdminUserDetail {
  id: string
  email: string
  fullName: string
  phoneNumber?: string | null
  avatarUrl?: string | null
  headline?: string | null
  role: UserRole
  tier: SubscriptionTier
  isActive: boolean
  emailVerified: boolean
  createdAt: string
  lastLoginAt?: string | null
  profileCompletedAt?: string | null
  countryCode?: string | null
  enrolments: AdminEnrolment[]
  authoredCourses: AdminAuthoredCourse[]
  totalPaid: number
  currency: string
  reviewsWritten: number
  threadCount: number
}

// ---------------------------------------------------------------- reports

export type ReportTarget = 'Course' | 'Review' | 'Message' | 'User'

export type ReportReason =
  | 'Spam' | 'Misleading' | 'OffensiveContent' | 'Harassment'
  | 'Copyright' | 'SexualContent' | 'Violence' | 'Other'

export type ReportStatus = 'Open' | 'Dismissed' | 'ActionTaken'

export interface Report {
  id: string
  target: ReportTarget
  targetId: string
  targetLabel: string
  reason: ReportReason
  details?: string | null
  status: ReportStatus
  reporterId: string
  reporterName: string
  reporterAvatarUrl?: string | null
  createdAt: string
  resolvedByName?: string | null
  resolutionNote?: string | null
  resolvedAt?: string | null
  /** Open reports against the same thing, this one included. */
  reportsOnTarget: number
}

export interface AdvertPlayback {
  id: string
  advertiser: string
  videoUrl: string
  durationSeconds: number
  clickThroughUrl?: string | null
  skipAfterSeconds: number
  /** No skip control at all; the advert must play out. */
  notSkippable: boolean
}

/** What to show around a lesson: a booked advert, a course promo, or neither. */
export interface AdBreak {
  advert?: AdvertPlayback | null
  promo?: Promo | null
}

export interface PromotedCourse {
  id: string
  title: string
  category: string
  creatorName: string
  isPromoted: boolean
  promoImpressions: number
  promoClicks: number
}

export type AdvertStatus = 'Scheduled' | 'Live' | 'Ended' | 'Off'

export interface Advert {
  id: string
  title: string
  advertiser: string
  videoUrl: string
  durationSeconds: number
  clickThroughUrl?: string | null
  startsAt: string
  endsAt: string
  isActive: boolean
  notSkippable: boolean
  priority: number
  status: AdvertStatus
  impressions: number
  clicks: number
  createdAt: string
}

export interface Promo {
  course: CourseListItem
  reason: string
  /** Seconds before the skip control appears. Zero means immediately skippable. */
  skipAfterSeconds: number
}

/** One course in the trending row, with the figure it was ranked on. */
export interface TrendingCourse {
  course: CourseListItem
  learners: number
}

export interface Trending {
  items: TrendingCourse[]
  /** False when the week was quiet and this fell back to all-time enrolments. */
  thisWeek: boolean
}

export interface CourseRecommendation {
  course: CourseListItem
  /** Why this was suggested, in words, so it reads as help rather than an advert. */
  reason: string
}

/** What the platform keeps from a paid enrolment, as the course form quotes it. */
export interface PricingTerms {
  commissionPercent: number
  /** Ceiling on the percentage for one enrolment. 0 means none. */
  commissionCap: number
  /** Flat amount added per paid enrolment. 0 means none. */
  orderFee: number
  currency: string
}

export type NotificationKind = 'CourseReviewed' | 'CoursePublished' | 'CourseReturned'

/** One bell-menu row. The text was composed when the event happened and is stored as-is. */
export interface AppNotification {
  id: string
  kind: NotificationKind
  title: string
  body: string
  /** The person who caused it, where there is one. Null for a platform event. */
  actorName?: string | null
  actorAvatarUrl?: string | null
  /** Where the row links, when that is a course. */
  courseId?: string | null
  courseSlug?: string | null
  createdAt: string
  isRead: boolean
}

export interface NotificationList {
  items: AppNotification[]
  unread: number
  total: number
}
