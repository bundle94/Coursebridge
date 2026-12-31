import { http } from './client'
import type {
  AdminPlan, AdminUser, AuthResponse, ChatMessage, ChatThread, CourseDetail, CourseListItem,
  CheckoutSession, CourseOption, CourseReview, CourseSection, DiscountCode, EnrolmentQuote,
  LessonNote, DeactivationImpact, DirectoryEntry, EnrollmentState,
  LiveClass, PagedResult, Participant, Plan, PlatformStats, ReviewList, SignupRange,
  Category, ConfigArea, ConfigChange, CourseReviewStatus, ModerationDetail, ModerationQueueItem,
  PermissionRow, PermissionCatalogueEntry, PlatformSetting,
  SignupSeries, SubscriptionTier, UserProfile, UserRole,
  EmailChangeStarted, PasswordResetStarted, UserPreferences,
  ProfileDetails, ProfileDetailsForm,
  EnrolmentFilter, EnrolmentSort, LearningStats, LearningWeek, MyLearning, CourseRecommendation,
  AdminReview, AdminUserDetail, PaymentLogEntry, Trending,
  NotificationList,
  PayoutHistoryEntry, PayoutRecord, PayoutStatus, PayoutSummary, PricingTerms,
  Report, ReportReason, ReportStatus, ReportTarget,
  WatchRange, WatchSeries, MessageSearchHit, BlockedUser, AdBreak, Advert, PromotedCourse,
} from '../lib/types'

// ---------------------------------------------------------------- auth

export interface StartRegistrationResponse {
  sessionId: string
  email: string
  expiresInSeconds: number
  /** Present in development only, so the wizard can be walked without a mail server. */
  devOtp?: string | null
}

export const authApi = {
  startRegistration: (role: UserRole, email: string) =>
    http.post<StartRegistrationResponse>('/api/auth/register/start', { role, email }).then((r) => r.data),

  verifyOtp: (sessionId: string, code: string) =>
    http.post<{ sessionId: string; verified: boolean }>('/api/auth/register/verify-otp', { sessionId, code })
      .then((r) => r.data),

  resendOtp: (sessionId: string) =>
    http.post<StartRegistrationResponse>('/api/auth/register/resend-otp', { sessionId }).then((r) => r.data),

  completeRegistration: (body: {
    sessionId: string; firstName: string; lastName: string; phoneNumber: string; password: string
  }) => http.post<AuthResponse>('/api/auth/register/complete', body).then((r) => r.data),

  login: (email: string, password: string, rememberMe: boolean) =>
    http.post<AuthResponse>('/api/auth/login', { email, password, rememberMe }).then((r) => r.data),

  refresh: () => http.post<AuthResponse>('/api/auth/refresh', {}).then((r) => r.data),

  /** Forgotten-password reset. Three steps; none of them require being signed in. */
  startPasswordReset: (email: string) =>
    http.post<PasswordResetStarted>('/api/auth/password-reset/start', { email }).then((r) => r.data),

  verifyPasswordReset: (requestId: string, code: string) =>
    http.post<{ resetToken: string }>('/api/auth/password-reset/verify', { requestId, code })
      .then((r) => r.data),

  completePasswordReset: (requestId: string, resetToken: string, newPassword: string) =>
    http.post('/api/auth/password-reset/complete', { requestId, resetToken, newPassword }),

  logout: () => http.post('/api/auth/logout'),

  me: () => http.get<UserProfile>('/api/auth/me').then((r) => r.data),

  updateProfile: (body: Partial<Pick<UserProfile, 'firstName' | 'lastName' | 'phoneNumber' | 'headline' | 'avatarUrl'>> & { bio?: string }) =>
    http.put<UserProfile>('/api/profile', body).then((r) => r.data),

  /** What deactivating would affect, for the confirmation dialog. */
  deactivationImpact: () =>
    http.get<DeactivationImpact>('/api/profile/deactivate/impact').then((r) => r.data),

  deactivate: (password: string) => http.post('/api/profile/deactivate', { password }),
}

// ---------------------------------------------------------------- account & preferences

export const accountApi = {
  changePassword: (body: {
    currentPassword: string; newPassword: string; signOutOtherSessions: boolean
  }) => http.post('/api/account/password', body),

  /** Sends a code to the *new* address; nothing changes until it is confirmed. */
  startEmailChange: (newEmail: string, password: string) =>
    http.post<EmailChangeStarted>('/api/account/email', { newEmail, password }).then((r) => r.data),

  /** A fresh code for a change already under way. No password: that was taken at the start. */
  resendEmailChange: (requestId: string) =>
    http.post<EmailChangeStarted>('/api/account/email/resend', { requestId }).then((r) => r.data),

  confirmEmailChange: (requestId: string, code: string) =>
    http.post<UserProfile>('/api/account/email/confirm', { requestId, code }).then((r) => r.data),

  /** The extra-details form: whether to ask, prior answers, and the option lists. */
  profileDetails: () =>
    http.get<ProfileDetailsForm>('/api/profile/details').then((r) => r.data),

  saveProfileDetails: (body: Partial<ProfileDetails> & { categoryIds: number[] }) =>
    http.put<ProfileDetails>('/api/profile/details', body).then((r) => r.data),

  /** Records that the prompt was closed unanswered, starting the re-ask interval. */
  dismissProfileDetails: () => http.post('/api/profile/details/dismiss'),

  preferences: () =>
    http.get<UserPreferences>('/api/profile/preferences').then((r) => r.data),

  savePreferences: (body: UserPreferences) =>
    http.put<UserPreferences>('/api/profile/preferences', body).then((r) => r.data),
}

// ---------------------------------------------------------------- courses

export interface CourseQuery {
  q?: string
  /** One or many - repeated as ?category=A&category=B. */
  category?: string | string[]
  free?: boolean
  /** Runtime buckets: lt10, 10to30, 30to60, 1to2, 2to3, gt3. */
  duration?: string[]
  /** 'popular' (the default) orders by enrolments; 'new' by publication date. */
  sort?: 'popular' | 'new'
  /** Drops anything the caller is already enrolled in. For rows that suggest. */
  excludeEnrolled?: boolean
  page?: number
  pageSize?: number
}

/** A catalogue category and how many published courses it holds. */
export interface CategoryCount {
  name: string
  count: number
}

export interface UpsertCourseBody {
  title: string
  description: string
  summary?: string
  category: string
  thumbnailUrl?: string | null
  prerequisites: { text: string; courseId?: string | null }[]
  isFree: boolean
  price: number
  currency: string
  isPublished: boolean
}

export interface UpsertLessonBody {
  /** Null files the lesson outside every section. */
  sectionId?: string | null
  title: string
  description?: string
  position: number
  videoUrl?: string | null
  durationSeconds: number
  isPreview: boolean
  resources: { kind: string; title: string; url: string; sizeBytes: number }[]
}

export const coursesApi = {
  browse: (params: CourseQuery) =>
    http.get<PagedResult<CourseListItem>>('/api/courses', { params }).then((r) => r.data),

  categories: () => http.get<string[]>('/api/courses/categories').then((r) => r.data),

  /** Most-watched this week, falling back to all-time when the week is quiet. */
  trending: (take = 10) =>
    http.get<Trending>('/api/courses/trending', { params: { take } }).then((r) => r.data),

  /** Categories the reader holds an enrolment in and has not exhausted, for the topic tabs. */
  enrolledCategories: () =>
    http.get<string[]>('/api/courses/categories/enrolled').then((r) => r.data),

  /** Categories with course counts, for the catalogue tiles. */
  categorySummary: () =>
    http.get<CategoryCount[]>('/api/courses/categories/summary').then((r) => r.data),

  /** Live courses matching a term, for the prerequisite typeahead. */
  search: (q: string, exclude?: string) =>
    http.get<CourseOption[]>('/api/courses/search', { params: { q, exclude } }).then((r) => r.data),

  /** Every category a creator may file under, admin-defined. */
  availableCategories: () =>
    http.get<string[]>('/api/courses/categories/available').then((r) => r.data),

  /** The commission a creator is charged, for the pricing note on the course form. */
  pricingTerms: () =>
    http.get<PricingTerms>('/api/courses/pricing-terms').then((r) => r.data),

  mine: () => http.get<CourseListItem[]>('/api/courses/mine').then((r) => r.data),

  get: (idOrSlug: string) => http.get<CourseDetail>(`/api/courses/${idOrSlug}`).then((r) => r.data),

  create: (body: UpsertCourseBody) => http.post<CourseDetail>('/api/courses', body).then((r) => r.data),

  update: (id: string, body: UpsertCourseBody) =>
    http.put<CourseDetail>(`/api/courses/${id}`, body).then((r) => r.data),

  remove: (id: string) => http.delete(`/api/courses/${id}`),

  addLesson: (courseId: string, body: UpsertLessonBody) =>
    http.post(`/api/courses/${courseId}/lessons`, body).then((r) => r.data),

  updateLesson: (courseId: string, lessonId: string, body: UpsertLessonBody) =>
    http.put(`/api/courses/${courseId}/lessons/${lessonId}`, body).then((r) => r.data),

  /** A student's own timestamped notes for one lesson. */
  notes: (lessonId: string) =>
    http.get<LessonNote[]>(`/api/lessons/${lessonId}/notes`).then((r) => r.data),

  addNote: (lessonId: string, seconds: number, body: string) =>
    http.post<LessonNote>(`/api/lessons/${lessonId}/notes`, { seconds, body }).then((r) => r.data),

  updateNote: (lessonId: string, noteId: string, seconds: number, body: string) =>
    http.put<LessonNote>(`/api/lessons/${lessonId}/notes/${noteId}`, { seconds, body }).then((r) => r.data),

  removeNote: (lessonId: string, noteId: string) =>
    http.delete(`/api/lessons/${lessonId}/notes/${noteId}`),

  /** Put a lesson back in the automatic-captions queue after a failure. */
  transcribe: (courseId: string, lessonId: string) =>
    http.post(`/api/courses/${courseId}/lessons/${lessonId}/transcribe`),

  removeLesson: (courseId: string, lessonId: string) =>
    http.delete(`/api/courses/${courseId}/lessons/${lessonId}`),

  addSection: (courseId: string, title: string) =>
    http.post<CourseSection>(`/api/courses/${courseId}/sections`, { title }).then((r) => r.data),

  renameSection: (courseId: string, sectionId: string, title: string) =>
    http.put<CourseSection>(`/api/courses/${courseId}/sections/${sectionId}`, { title }).then((r) => r.data),

  /** Removes the heading only; its lessons become ungrouped. */
  removeSection: (courseId: string, sectionId: string) =>
    http.delete(`/api/courses/${courseId}/sections/${sectionId}`),

  reorderSections: (courseId: string, order: string[]) =>
    http.put(`/api/courses/${courseId}/sections/order`, order),

  /** A few courses worth suggesting, given who is asking and what they are looking at. */
  recommendations: (idOrSlug: string, take = 3) =>
    http.get<CourseRecommendation[]>(`/api/courses/${idOrSlug}/recommendations`, { params: { take } })
      .then((r) => r.data),

  /**
   * The promo to show around a lesson, if any. Returns null on 204 - the server decides
   * whether this viewer sees promos at all.
   */
  adBreak: (courseId: string, lessonId: string) =>
    http.get<AdBreak | ''>('/api/promos/next', { params: { courseId, lessonId } })
      .then((r) => (r.status === 204 || !r.data ? null : (r.data as AdBreak))),

  recordAdvertClick: (advertId: string) => http.post(`/api/promos/adverts/${advertId}/click`),

  /** New courses matched to the signed-in student, newest first where the signals tie. */
  forYou: (take = 10) =>
    http.get<CourseRecommendation[]>('/api/courses/for-you', { params: { take } })
      .then((r) => r.data),

  /** Sends the course to an administrator for review. */
  submitForReview: (id: string) =>
    http.post<CourseDetail>(`/api/courses/${id}/submit`).then((r) => r.data),
}

export const reportsApi = {
  /** Flag something. Anyone signed in may report anything they can see. */
  create: (body: { target: ReportTarget; targetId: string; reason: ReportReason; details?: string }) =>
    http.post('/api/reports', body),
}

export const moderationApi = {
  queue: (status?: CourseReviewStatus) =>
    http.get<ModerationQueueItem[]>('/api/admin/moderation/queue', { params: { status } })
      .then((r) => r.data),

  pendingCount: () => http.get<number>('/api/admin/moderation/queue/count').then((r) => r.data),

  detail: (courseId: string) =>
    http.get<ModerationDetail>(`/api/admin/moderation/${courseId}`).then((r) => r.data),

  decide: (courseId: string, body: {
    decision: CourseReviewStatus
    note?: string
    lessonNotes: { lessonId: string; body: string }[]
  }) => http.post(`/api/admin/moderation/${courseId}/decision`, body),

  unpublish: (courseId: string, note: string) =>
    http.post(`/api/admin/moderation/${courseId}/unpublish`, { decision: 'ChangesRequested', note }),
}

export const enrollmentsApi = {
  /** Monday-to-Sunday activity for the week in progress. */
  week: () => http.get<LearningWeek>('/api/enrollments/week').then((r) => r.data),

  mine: (params: {
    filter?: EnrolmentFilter; sort?: EnrolmentSort; page?: number; pageSize?: number
  } = {}) => http.get<MyLearning>('/api/enrollments', { params }).then((r) => r.data),

  /** Watch time and totals for the My learning header. */
  stats: () => http.get<LearningStats>('/api/enrollments/stats').then((r) => r.data),

  /** Watch time split by course category over a trailing window. */
  watchSeries: (range: WatchRange) =>
    http.get<WatchSeries>('/api/enrollments/watch-series', { params: { range } })
      .then((r) => r.data),

  /** What enrolling would cost. A preview - it redeems nothing. */
  quote: (courseId: string, code?: string) =>
    http.get<EnrolmentQuote>(`/api/enrollments/${courseId}/quote`, { params: { code } })
      .then((r) => r.data),

  enroll: (courseId: string, discountCode?: string) =>
    http.post<EnrollmentState>(`/api/enrollments/${courseId}`, { discountCode: discountCode ?? null })
      .then((r) => r.data),

  recordProgress: (courseId: string, lessonId: string, secondsWatched: number, completed = false) =>
    http.post<EnrollmentState>(`/api/enrollments/${courseId}/progress`, { lessonId, secondsWatched, completed })
      .then((r) => r.data),

  students: (courseId: string) =>
    http.get<{
      studentId: string; name: string; avatarUrl?: string | null; enrolledAt: string
      completedAt?: string | null; lessonsCompleted: number; lessonTotal: number; percentComplete: number
    }[]>(`/api/enrollments/course/${courseId}/students`).then((r) => r.data),

}

export type ReviewSort = 'recent' | 'highest' | 'lowest'

export const reviewsApi = {
  list: (courseId: string, params: { stars?: number; sort?: ReviewSort; page?: number; pageSize?: number } = {}) =>
    http.get<ReviewList>(`/api/courses/${courseId}/reviews`, { params }).then((r) => r.data),

  /** Creates or replaces the caller's review for the course. */
  upsert: (courseId: string, rating: number, body?: string) =>
    http.put<CourseReview>(`/api/courses/${courseId}/reviews`, { rating, body }).then((r) => r.data),

  remove: (courseId: string, studentId?: string) =>
    http.delete(`/api/courses/${courseId}/reviews`, { params: { studentId } }),

  /** Course creator's public response to one review. */
  reply: (courseId: string, reviewId: string, body: string) =>
    http.put<CourseReview>(`/api/courses/${courseId}/reviews/${reviewId}/reply`, { body })
      .then((r) => r.data),

  removeReply: (courseId: string, reviewId: string) =>
    http.delete(`/api/courses/${courseId}/reviews/${reviewId}/reply`),
}

// ---------------------------------------------------------------- chat & live

export const chatApi = {
  threads: () => http.get<ChatThread[]>('/api/chat/threads').then((r) => r.data),

  openThread: (courseId: string) =>
    http.post<ChatThread>('/api/chat/threads', { courseId }).then((r) => r.data),

  /** Total unread across every conversation, for the sidebar badge. */
  unreadCount: () => http.get<number>('/api/chat/unread-count').then((r) => r.data),

  /** Opens (or creates) a course's group channel. */
  openCourseGroup: (courseId: string) =>
    http.post<ChatThread>(`/api/chat/threads/course/${courseId}`).then((r) => r.data),

  deleteMessage: (messageId: string) => http.delete(`/api/chat/messages/${messageId}`),

  searchMessages: (q: string, threadId?: string) =>
    http.get<MessageSearchHit[]>('/api/chat/search', { params: { q, threadId } })
      .then((r) => r.data),

  blocks: () => http.get<BlockedUser[]>('/api/chat/blocks').then((r) => r.data),
  block: (userId: string) => http.post(`/api/chat/blocks/${userId}`),
  unblock: (userId: string) => http.delete(`/api/chat/blocks/${userId}`),

  messages: (threadId: string, before?: string) =>
    http.get<ChatMessage[]>(`/api/chat/threads/${threadId}/messages`, { params: { before } })
      .then((r) => r.data),

  markRead: (threadId: string) => http.post(`/api/chat/threads/${threadId}/read`),

  /** Admin only: people who can be messaged directly. */
  directory: (q: string) =>
    http.get<DirectoryEntry[]>('/api/chat/directory', { params: { q: q || undefined } })
      .then((r) => r.data),

  /** Admin only: open a course-less thread with any user. */
  openDirectThread: (userId: string) =>
    http.post<ChatThread>('/api/chat/threads/direct', { userId }).then((r) => r.data),
}

export const liveApi = {
  /** Every unfinished class on the platform. Admin oversight, not "mine". */
  all: () => http.get<LiveClass[]>('/api/live-classes/all').then((r) => r.data),

  upcoming: () => http.get<LiveClass[]>('/api/live-classes').then((r) => r.data),

  /** Everything scheduled inside a window, finished classes included, for the calendar. */
  calendar: (from: Date, to: Date) =>
    http.get<LiveClass[]>('/api/live-classes/calendar', {
      params: { from: from.toISOString(), to: to.toISOString() },
    }).then((r) => r.data),

  get: (id: string) => http.get<LiveClass>(`/api/live-classes/${id}`).then((r) => r.data),

  lobby: (id: string) => http.get<Participant[]>(`/api/live-classes/${id}/lobby`).then((r) => r.data),

  schedule: (body: {
    courseId: string
    title: string
    description?: string
    scheduledFor: string
    /** Further occurrences of a repeating class; the server creates one class per date. */
    repeatDates?: string[]
    durationMinutes: number
  }) =>
    http.post<LiveClass>('/api/live-classes', body).then((r) => r.data),

  start: (id: string) => http.post(`/api/live-classes/${id}/start`),
  end: (id: string) => http.post(`/api/live-classes/${id}/end`),
}

// ---------------------------------------------------------------- billing, uploads, admin

export const subscriptionsApi = {
  plans: () => http.get<Plan[]>('/api/subscriptions/plans').then((r) => r.data),
  matrix: () => http.get<{ role: string; permission: string; minimumTier: string }[]>('/api/subscriptions/matrix')
    .then((r) => r.data),
  mine: () => http.get('/api/subscriptions/mine').then((r) => r.data),
  change: (tier: SubscriptionTier, months = 1) =>
    http.post<AuthResponse>('/api/subscriptions/change', { tier, months }).then((r) => r.data),
}

export interface StoredFile {
  url: string
  fileName: string
  sizeBytes: number
  contentType: string
}

const upload = (path: string, file: Blob, fileName?: string) => {
  const form = new FormData()
  form.append('file', file, fileName ?? (file as File).name)
  return http.post<StoredFile>(path, form, { headers: { 'Content-Type': 'multipart/form-data' } })
    .then((r) => r.data)
}

export const paymentsApi = {
  /**
   * Starts a checkout. Returns a Stripe URL to send the browser to, or `enrolled` when
   * there was nothing to pay.
   */
  checkout: (courseId: string, discountCode?: string) =>
    http.post<CheckoutSession>(`/api/payments/checkout/${courseId}`,
      { discountCode: discountCode ?? null }).then((r) => r.data),
}

export const discountCodesApi = {
  list: () => http.get<DiscountCode[]>('/api/admin/discount-codes').then((r) => r.data),

  create: (body: Omit<DiscountCode, 'id' | 'redemptions' | 'isLive' | 'courseTitle'>) =>
    http.post<DiscountCode>('/api/admin/discount-codes', body).then((r) => r.data),

  update: (id: string, body: Omit<DiscountCode, 'id' | 'redemptions' | 'isLive' | 'courseTitle'>) =>
    http.put<DiscountCode>(`/api/admin/discount-codes/${id}`, body).then((r) => r.data),

  remove: (id: string) => http.delete(`/api/admin/discount-codes/${id}`),
}

export const uploadsApi = {
  video: (file: File) => upload('/api/uploads/video', file),
  pdf: (file: File) => upload('/api/uploads/pdf', file),
  captions: (file: File) => upload('/api/uploads/captions', file),
  image: (file: File) => upload('/api/uploads/image', file),
  voiceNote: (blob: Blob) => upload('/api/uploads/voice-note', blob, 'voice-note.webm'),

  /** A PDF attached to a chat message. Open to anyone in a conversation, unlike `pdf`. */
  chatFile: (file: File) => upload('/api/uploads/chat-file', file, file.name),
}

export const advertsApi = {
  all: () => http.get<Advert[]>('/api/admin/adverts').then((r) => r.data),
  create: (body: AdvertForm) => http.post<Advert>('/api/admin/adverts', body).then((r) => r.data),
  update: (id: string, body: AdvertForm) =>
    http.put<Advert>(`/api/admin/adverts/${id}`, body).then((r) => r.data),
  remove: (id: string) => http.delete(`/api/admin/adverts/${id}`),

  coursePromos: () =>
    http.get<PromotedCourse[]>('/api/admin/course-promos').then((r) => r.data),
  setPromoted: (courseId: string, promoted: boolean) =>
    http.post(`/api/admin/course-promos/${courseId}`, promoted, {
      headers: { 'Content-Type': 'application/json' },
    }),
}

export interface AdvertForm {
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
}

export const configApi = {
  permissions: () =>
    http.get<PermissionRow[]>('/api/admin/config/permissions').then((r) => r.data),

  permissionCatalogue: () =>
    http.get<PermissionCatalogueEntry[]>('/api/admin/config/permissions/catalogue').then((r) => r.data),

  /** Pass null as the tier to revoke the permission from the role entirely. */
  setPermission: (role: UserRole, permission: string, minimumTier: SubscriptionTier | null) =>
    http.put('/api/admin/config/permissions', { role, permission, minimumTier }),

  settings: () => http.get<PlatformSetting[]>('/api/admin/config/settings').then((r) => r.data),

  setSetting: (key: string, value: number) =>
    http.put<{ key: string; value: number }>('/api/admin/config/settings', { key, value })
      .then((r) => r.data),

  categories: () => http.get<Category[]>('/api/admin/config/categories').then((r) => r.data),

  createCategory: (name: string, position: number) =>
    http.post<Category>('/api/admin/config/categories', { name, position, isActive: true })
      .then((r) => r.data),

  updateCategory: (id: number, body: { name: string; position: number; isActive: boolean }) =>
    http.put(`/api/admin/config/categories/${id}`, body),

  deleteCategory: (id: number) => http.delete(`/api/admin/config/categories/${id}`),

  changes: (params: { area?: ConfigArea; page?: number; pageSize?: number } = {}) =>
    http.get<PagedResult<ConfigChange>>('/api/admin/config/changes', { params }).then((r) => r.data),
}

export const adminApi = {
  stats: () => http.get<PlatformStats>('/api/admin/stats').then((r) => r.data),

  signups: (range: SignupRange) =>
    http.get<SignupSeries>('/api/admin/stats/signups', { params: { range } }).then((r) => r.data),
  users: (params: { q?: string; role?: UserRole; page?: number; pageSize?: number }) =>
    http.get<PagedResult<AdminUser>>('/api/admin/users', { params }).then((r) => r.data),
  setActive: (id: string, active: boolean) => http.post(`/api/admin/users/${id}/active`, active),
  setTier: (id: string, tier: SubscriptionTier) => http.post(`/api/admin/users/${id}/tier`, JSON.stringify(tier), {
    headers: { 'Content-Type': 'application/json' },
  }),
  courses: (params: { q?: string; published?: boolean; page?: number; pageSize?: number } = {}) =>
    http.get<PagedResult<CourseListItem>>('/api/admin/courses', { params }).then((r) => r.data),
  setPublished: (id: string, published: boolean) => http.post(`/api/admin/courses/${id}/published`, published),

  /** What the platform owes each creator, from the per-sale snapshots. */
  payouts: () => http.get<PayoutSummary>('/api/admin/payouts').then((r) => r.data),
  payoutCount: () => http.get<number>('/api/admin/payouts/count').then((r) => r.data),
  payments: (params: { q?: string; page?: number; pageSize?: number } = {}) =>
    http.get<PagedResult<PaymentLogEntry>>('/api/admin/payments', { params }).then((r) => r.data),

  payoutLedger: (params: { status?: PayoutStatus; page?: number; pageSize?: number } = {}) =>
    http.get<PagedResult<PayoutHistoryEntry>>('/api/admin/payouts/history', { params })
      .then((r) => r.data),

  payoutHistory: (creatorId: string) =>
    http.get<PayoutRecord[]>(`/api/admin/payouts/${creatorId}/history`).then((r) => r.data),
  recordPayout: (
    creatorId: string,
    body: { amount: number; reference?: string; note?: string; alreadyPaid: boolean },
  ) => http.post<PayoutRecord>(`/api/admin/payouts/${creatorId}`, body).then((r) => r.data),
  updatePayout: (id: string, body: { status: PayoutStatus; reference?: string; note?: string }) =>
    http.patch(`/api/admin/payouts/record/${id}`, body).then(() => undefined),

  reports: (params: { status?: ReportStatus; page?: number; pageSize?: number } = {}) =>
    http.get<PagedResult<Report>>('/api/admin/reports', { params }).then((r) => r.data),

  openReportCount: () => http.get<number>('/api/admin/reports/count').then((r) => r.data),

  resolveReport: (id: string, status: ReportStatus, note?: string) =>
    http.post(`/api/admin/reports/${id}/resolve`, { status, note }),

  /** Every review on the platform, so one can be found and acted on. */
  reviews: (params: { q?: string; rating?: number; page?: number; pageSize?: number } = {}) =>
    http.get<PagedResult<AdminReview>>('/api/admin/reviews', { params }).then((r) => r.data),

  userDetail: (id: string) =>
    http.get<AdminUserDetail>(`/api/admin/users/${id}`).then((r) => r.data),

  plans: () => http.get<AdminPlan[]>('/api/admin/plans').then((r) => r.data),

  setPlanPrice: (tier: SubscriptionTier, monthlyPrice: number) =>
    http.put(`/api/admin/plans/${tier}`, { monthlyPrice }),
}

export const notificationsApi = {
  list: (take = 10, skip = 0) =>
    http.get<NotificationList>('/api/notifications', { params: { take, skip } }).then((r) => r.data),

  readAll: () => http.post('/api/notifications/read-all'),

  read: (id: string) => http.post(`/api/notifications/${id}/read`),
}
