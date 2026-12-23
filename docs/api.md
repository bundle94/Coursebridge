# API reference

Base URL `http://localhost:5080`. Swagger UI is at `/swagger` in Development.

Authenticated endpoints take `Authorization: Bearer <access token>`. The refresh cookie is sent
automatically by the browser and is scoped to `/api/auth`.

`403` means the role is right but the plan is not — the client turns these into an upgrade prompt.
`402` is used by the chat thread endpoint for the same reason, where the distinction is useful.

## Auth — `/api/auth`

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/register/start` | — | Step 1+2: role and email. Sends the OTP. |
| POST | `/register/verify-otp` | — | Step 3: check the six digit code. |
| POST | `/register/resend-otp` | — | New code; max three per session, and no more than one every 45 seconds. |
| POST | `/register/complete` | — | Step 4: name, phone, password. Creates the account. |
| POST | `/login` | — | `{ email, password, rememberMe }`. |
| POST | `/refresh` | cookie | Rotates the refresh token, returns a new access token. |
| POST | `/logout` | ✓ | Revokes the current refresh token. |
| GET | `/me` | ✓ | Current profile, tier and permissions. |

Both `register/start` and `register/resend-otp` enforce a 45-second cooldown on sending a
code, matching the countdown the wizard shows on the OTP step. Inside it the existing session
id comes back and no mail goes out — the wizard already open keeps working, and the resend
allowance is not spent, so a throttled call costs the user nothing. The cooldown lives here
rather than only behind the disabled button because both endpoints are anonymous and mail
whatever address they are handed: the per-session cap alone did not help, since restarting the
wizard in a loop simply created a new session each time.

Plan prices live in the `plan_prices` table, not in code. `PUT /api/admin/plans/{tier}`
rejects the Free tier (`400 free_is_free`) and any price at or below zero
(`400 price_required`). Changing a price affects **new subscriptions only** — each
subscription snapshots the price it was sold at, so the revenue figures do not move when a
price is edited.

## Platform configuration — `/api/admin/config`

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/permissions` | `ManageSubscriptions` | The live role/permission/tier matrix. |
| GET | `/permissions/catalogue` | `ManageSubscriptions` | Every permission that exists, grouped and labelled. |
| PUT | `/permissions` | `ManageSubscriptions` | `{ role, permission, minimumTier }`; null tier revokes. |
| GET | `/settings` | `ManageSubscriptions` | Tunable thresholds with their bounds, defaults and audit. |
| PUT | `/settings` | `ManageSubscriptions` | `{ key, value }`, rejected outside the declared range. |
| GET · POST | `/categories` | `ManageAllCourses` | List and create course categories. |
| PUT · DELETE | `/categories/{id}` | `ManageAllCourses` | Rename, reorder, hide, or delete an unused one. |
| GET | `/changes` | `ViewPlatformAnalytics` | The change log, newest first. `area`, `page`, `pageSize`. |

Every write above is recorded in `configuration_changes` with its before and after value, the
actor, and the time. There is no endpoint that edits or deletes a log entry — the log is
append-only, and a change that reverses an earlier one is recorded as its own entry rather
than erasing it. A write that changes nothing is not logged.

Permissions are resolved from `role_permissions` at runtime, not from compiled constants, so
repackaging the plans needs no deployment. They are stamped into the access token, so a change
reaches a signed-in user on their next token refresh rather than instantly.

An admin cannot revoke `ManageSubscriptions` or `ManageUsers` from the Admin role
(`400 locked_permission`) — that would lock everyone out of this screen.

Renaming a category carries the courses filed under it along, since courses store the category
by name. A category still in use cannot be deleted (`400 category_in_use`); hide it instead.

## Profile — `/api/profile`

| Method | Path | Auth | Purpose |
|---|---|---|---|
| PUT | `/` | ✓ | Update name, phone, headline, bio, avatar. |
| GET | `/preferences` | ✓ | The caller's own settings. Creates the row with defaults on first read. |
| PUT | `/preferences` | ✓ | Replace them. Rejects an unknown `timeZoneId`; clamps `playbackSpeed` to 0.5–2.0. |
| GET | `/deactivate/impact` | ✓ | What deactivating would affect, for the confirmation dialog. |
| POST | `/deactivate` | ✓ | Deactivate the caller's own account. `{ password }`. |

Deactivation sets `IsActive = false`, revokes every refresh token and clears the refresh cookie,
so all sessions end immediately and sign-in returns `401 account_disabled`. It also **unpublishes
the user's courses** and **cancels the classes they were due to host**, so nobody can buy a course
or wait for a session whose creator is gone. Nothing is deleted — an admin can re-enable the
account via `POST /api/admin/users/{id}/active`, though courses must be re-published by hand.

Students already enrolled keep full access to an unpublished course: `GET /api/courses/{id}`
allows anyone with an enrolment, so unpublishing stops new enrolments without revoking existing
ones.

The password is re-entered (`400 password_incorrect` otherwise) so an unattended session cannot
be used to disable someone's account, and the only remaining active administrator is refused
(`400 last_admin`) rather than leaving the platform unadministrable.

## Account security — `/api/account`

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/password` | ✓ | `{ currentPassword, newPassword, signOutOtherSessions }`. |
| POST | `/email` | ✓ | Start an address change. `{ newEmail, password }` → `{ requestId, newEmail, expiresInSeconds, devOtp? }`. Rate limited, see below. |
| POST | `/email/resend` | ✓ | New code for a change in flight. `{ requestId }`. No password. |
| POST | `/email/confirm` | ✓ | `{ requestId, code }` → the updated profile. |

**Password.** The current password is required (`400 password_incorrect`), the new one must
differ (`400 password_unchanged`) and must be at least 8 characters with an uppercase letter and
a digit (`400 password_weak`). `signOutOtherSessions` revokes every refresh token but keeps the
calling device signed in. A confirmation email is always sent, whatever the notification
preferences say — it is how a victim of a takeover finds out.

**Email.** Two steps, because the address is the sign-in identity. The code goes to the **new**
address, which proves it can receive mail there, so a typo can never lock anyone out; the old
address is notified only once the change has gone through. The password is re-entered
(`400 password_incorrect`) so an unattended session cannot move the account. The address is
checked for collisions both when the change starts (`409 email_taken`) and again on confirm, in
case it was claimed in between. Five wrong codes burn the request; the comparison is
constant-time. `devOtp` is only ever populated outside production.

A 45-second cooldown applies to sending the code, the same one the registration and reset
flows use. Being signed in is not a reason to skip it: the address a change is mailed to is
chosen by the caller and belongs to somebody else, so an account would otherwise be a way to
mail a stranger on repeat. Asking again for the **same** address inside the window returns the
existing request and sends nothing — the code already in the inbox is still live. A
**different** address inside the window is refused with `429 resend_cooldown` and a
`Retry-After` header, since rotating the target is the shape mail-bombing takes; the message
names the seconds left, because correcting a typo lands there too.

`email/resend` takes no password, unlike starting a change. The change was authorised when it
began and resending can only mail the address approved then, so asking again would buy nothing
— and would mean the page holding a password for the length of the flow, which is the worse
trade. It is bound to the caller's own request (`404 request_not_found` otherwise, which is
also what another user's request id returns). A new code retires the previous one, since only
the hash is stored, and the wrong-code counter resets with it.

## Password reset — `/api/auth/password-reset`

Anonymous, which makes it the most exposed surface on the platform.

| Method | Path | Purpose |
|---|---|---|
| POST | `/start` | `{ email }` → `{ requestId, expiresInSeconds, devOtp? }`. |
| POST | `/verify` | `{ requestId, code }` → `{ resetToken }`. |
| POST | `/complete` | `{ requestId, resetToken, newPassword }` → `204`. |

**Nothing here reveals whether an address has an account.** `start` always returns `200` with a
request id; an address with no active account gets a synthetic id that matches no row. `verify`
then answers every failure — unknown id, expired, attempts exhausted, wrong code — with one
identical `otp_invalid` body and no attempt counter, because "wrong code, 4 attempts left"
against "expired" would be enough to tell the two cases apart and turn the endpoint into a
membership test for any email list.

The two-stage split is a usability decision: checking the code before asking for a password
means someone who mistypes it finds out first. The reset token is 32 random bytes, stored
hashed like a refresh token, single-use, and expires with the request. Completing a reset
revokes every refresh token for that user — a reset is what you do when you think someone else
has the old password — and sends a confirmation email.

**Resending** is `start` called again: outside a 45-second cooldown it supersedes the in-flight
request and sends a fresh code, which retires the previous one. Inside the cooldown it returns
the existing request id and sends nothing, so the page the user already has open keeps working
and the response stays indistinguishable from a real send. The cooldown is enforced server-side
rather than only in the UI, because an anonymous endpoint that emails an arbitrary address is
otherwise a way to flood a stranger's inbox.

## Extra profile details — `/api/profile/details`

Analytics data: where someone is, what they want to learn, what they are here for.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/` | ✓ | `{ required, details, countries, categories }` — everything the form needs in one call. |
| PUT | `/` | ✓ | Save the answers. Stamps `User.ProfileCompletedAt`. |

**Only three fields are required**: `countryCode`, `primaryGoal` and at least one
`categoryIds` entry. Everything else is optional and may be left null or answered "prefer not
to say". That split is deliberate — the three feed recommendations and the catalogue, so they
are part of delivering the service; the rest is for analytics, and making analytics the price
of entry is neither fair nor, under GDPR, consent worth having.

`required` is true only when the platform setting `profile.require_extra_details` is on **and**
this person's `ProfileCompletedAt` is null. The client shows the form non-dismissibly in that
case. Turning the setting off never discards answers already given.

Server-side hygiene, none of which the client is trusted for: the country is validated against
a fixed ISO 3166-1 list (`400 unknown_country`), categories must exist and be active
(`400 unknown_category`), free-text fields are trimmed to null, `genderSelfDescribed` is only
kept when `gender` is `SelfDescribed`, and the creator-only fields are discarded for anyone who
is not a creator. Interests are replaced wholesale on each save rather than merged: editing is
a new answer, not an addition.

Why closed lists everywhere: the point of collecting this is to `GROUP BY` it, and free text
turns "UK", "U.K." and "United Kingdom" into three countries no chart can repair afterwards.

Age is a **band**, not a date of birth. The segmentation value is identical, the field is far
less sensitive, and it avoids holding an exact birth date for a minor who signed up without
anyone asking their age.

## Recommendations — `GET /api/courses/{idOrSlug}/recommendations`

Returns a few courses worth suggesting, each with the reason in words. Anonymous callers get
the popular-and-well-rated fallback; a signed-in caller has their stated interests and
enrolment history folded in.

Scored rather than filtered, so a thin signal still produces something: stated interest +3,
same creator as the course being viewed +2, same category +2, a category already enrolled in
+1, well rated +1, with rating then enrolment count as tie-breaks. Always excluded: the
course being viewed, anything the caller is already enrolled in, their own courses, and
anything unpublished.

The reason travels with each result because an unexplained recommendation is
indistinguishable from an advert.

## Reports — `/api/reports` and `/api/admin/reports`

The only route for trouble found **after** publication. Course review gates what goes live;
nothing watched what happened next.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/api/reports` | ✓ | Flag something. `{ target, targetId, reason, details? }`. |
| GET | `/api/admin/reports` | ModerateCourses | The queue; `status` filters, open sorts first. |
| GET | `/api/admin/reports/count` | ModerateCourses | Open count, for a badge. |
| POST | `/api/admin/reports/{id}/resolve` | ModerateCourses | `{ status, note? }`. Open is not a resolution. |

A report stores a **target type plus a bare id**, not four nullable foreign keys: adding a
reportable thing later costs no migration, and a report about something since deleted is
still worth keeping. For the same reason `TargetLabel` is copied in at filing time - the
usual outcome of a report is that the thing stops existing, and a queue of bare ids is not a
queue anyone can work.

Guards: you cannot report yourself (`400 self_report`), cannot report something that is not
there (`404 target_not_found`), and cannot pile several reports onto one thing - a unique
index on `(reporter, target, targetId)` backs the `409 already_reported`. The queue reports
`reportsOnTarget`, so three people flagging one course reads differently from one person.

## Admin money and moderation

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/admin/payouts` | ManageSubscriptions | Per-creator earnings from the per-sale snapshots. |
| GET | `/api/admin/reviews` | ModerateCourses | Every review, searchable, so one can be found. |
| GET | `/api/admin/users/{id}` | ManageUsers | One account in full: enrolments, courses, spend, activity. |

Payouts are built entirely from `AmountPaid`, `PlatformFee` and `CreatorEarnings` as written
at the moment of sale. Recomputing from today's commission rate would quietly rewrite what a
creator earned every time an administrator edited it. They are **earnings, not payments** -
nothing records money actually sent, because no payment provider is wired up.

The reviews list shows author names in full regardless of the author's review-visibility
preference: that setting governs what other learners see, and moderating an anonymous review
you cannot attribute is not moderation. Removal reuses the existing
`DELETE /api/courses/{id}/reviews?studentId=`, which always admitted an admin for anyone's
review - nothing in the product had ever called it with a `studentId`, so the capability was
unreachable until this screen existed.

## User preferences

Stored in `user_preferences`, one row per user, created lazily on first read.

| Field | Default | Effect |
|---|---|---|
| `timeZoneId` | `UTC` | Class times, in the app and in notification email. |
| `reviewVisibility` | `FullName` | `FullName`, `Initials` (`A.N.`) or `Anonymous`. |
| `showProfilePublicly` | `true` | When false, the headline is withheld from `creator` on course payloads. |
| `availableForMessages` | `true` | When false, `POST /api/chat/threads` returns `403 messages_closed`. |
| `notifyDesktopCalls` | `true` | Desktop notification for an incoming call. |
| `emailOnNewMessage` | `true` | Sent from the chat hub, only when the recipient has no connection open, and at most once per conversation per 30 minutes. |
| `emailOnCourseDecision` | `true` | Sent from `POST /api/admin/moderation/{id}/decision`. |
| `emailOnNewCourseReview` | `true` | Sent on a student's *first* review, not on edits. |
| `emailOnLiveClassScheduled` | `true` | Sent to every enrolled student from `POST /api/live-classes`. |
| `playbackSpeed` | `1.0` | Starting speed for lesson video. |
| `autoplayNextLesson` | `true` | Advance after a lesson finishes, on a cancellable countdown. |

Review visibility is applied **server-side**, in `Mapping.ToDto(review, viewerId, visibility)` —
masking it in the client would still ship the real name in the payload. The avatar is dropped
along with the name. The author always sees their own name on their own review.

Notification email is best-effort: it is sent after the triggering action has been saved, and a
failure is logged rather than thrown, so a dead mail server never rolls back a decision or a
scheduled class.

## Courses — `/api/courses`

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/` | — | Published catalogue. `q`, `category`, `free`, `page`, `pageSize`. |
| GET | `/categories` | — | Distinct categories in use. |
| GET | `/mine` | `ManageOwnCourses` | The caller's own courses, drafts included. |
| GET | `/{idOrSlug}` | — | Detail. Media URLs only for the enrolled or the owner. |
| POST | `/` | `CreateCourse` | Create. |
| PUT | `/{id}` | `ManageOwnCourses` | Update (owner or admin). |
| DELETE | `/{id}` | `ManageOwnCourses` | Delete (owner or admin). |
| POST | `/{id}/submit` | `ManageOwnCourses` | Send the course for review. Needs a description and at least one lesson. |
| POST | `/{id}/lessons` | `ManageOwnCourses` | Add a lesson with its resources. |
| PUT | `/{id}/lessons/{lessonId}` | `ManageOwnCourses` | Replace a lesson. |
| DELETE | `/{id}/lessons/{lessonId}` | `ManageOwnCourses` | Remove a lesson. |

## Enrolments — `/api/enrollments`

`GET /` takes `filter` (All, InProgress, Completed), `sort` (LastWatched, RecentlyEnrolled,
Title, Progress), `page` and `pageSize`, and returns `{ items, total, page, pageSize,
counts }`. The counts cover the whole collection rather than the page, because once the list
is paged the client can no longer work out the tab totals itself. Sorting is server-side for
the same reason: a client can only reorder the slice it happens to hold.

Each item carries `nextLessonTitle` and `lastWatchedAt` alongside the existing state, so a
card can name the next lesson and link into the player rather than to the course page.

`GET /stats` returns watch time and totals for the My learning header.

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/` | ✓ | The caller's enrolments with progress. |
| POST | `/{courseId}` | `EnrollInFreeCourse` | Enrol. Paid courses also need `EnrollInPaidCourse`. |
| POST | `/{courseId}/progress` | `TrackOwnProgress` | `{ lessonId, secondsWatched, completed }`. |
| GET | `/course/{courseId}/students` | `ViewOwnAnalytics` | Roster with progress (owner or admin). |

## Publishing review — `/api/admin/moderation`

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/queue` | `ModerateCourses` | Courses awaiting a decision, longest-waiting first. `status` to see other states. |
| GET | `/queue/count` | `ModerateCourses` | How many are waiting. |
| GET | `/{courseId}` | `ModerateCourses` | The course with every lesson, its media, and the feedback history. |
| POST | `/{courseId}/decision` | `ModerateCourses` | `{ decision, note?, lessonNotes[] }`. |
| POST | `/{courseId}/unpublish` | `ModerateCourses` | Take a live course down with a reason. |

A creator cannot publish directly: setting `isPublished` on create or update, or calling
`/submit`, moves the course to `PendingReview`. Only `Approved` sets `IsPublished`. Admins
still publish outright.

A decision other than `Approved` must carry feedback — overall, against a lesson, or both
(`400 feedback_required`). Notes are a thread rather than one overwritten field, so a creator
can see what was asked across resubmissions, and they are returned only to the course's own
creator or an admin.

`CourseReviewStatus`: `Draft` · `PendingReview` · `Approved` · `ChangesRequested` · `Rejected`.

With `moderation.require_review_on_edit` on, a creator making a **material** change to a
published course — its title, summary, description, or any lesson — takes it off the
catalogue and returns it to the queue, flagged `reviewedBefore`. Price, category,
prerequisites and artwork do not. Admin edits never trigger it. Off by default.

## Reviews — `/api/courses/{courseId}/reviews`

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/` | — | Summary, histogram and a page of reviews. `stars`, `sort` (`recent`/`highest`/`lowest`), `page`, `pageSize`. |
| PUT | `/` | `ReviewEnrolledCourse` | Create or replace the caller's review. `{ rating: 1-5, body? }`. |
| DELETE | `/` | ✓ | Remove the caller's review; admins may pass `?studentId=` to remove anyone's. |

One review per student per course, enforced by a unique index, so `PUT` is an upsert. Writing
requires an enrolment in that course (`403 not_enrolled` otherwise), and a creator cannot review
their own course (`400 own_course`). Ratings are constrained to 1–5 by both model validation and
a database check constraint.

### Creator replies

| Method | Path | Permission | Purpose |
|---|---|---|---|
| PUT | `/{reviewId}/reply` | `RespondToReviews` | Write or replace the public response. `{ body }`. |
| DELETE | `/{reviewId}/reply` | `RespondToReviews` | Remove the response. |

At most one reply per review. Only the creator of **that** course may reply — another creator
gets `403 not_course_creator` — and admins may reply anywhere. The reply is returned inline on
the review as `reply: { body, authorName, authorAvatarUrl, repliedAt, updatedAt }`.

## Chat — `/api/chat`

| Method | Path | Purpose |
|---|---|---|
| GET | `/threads` | Threads the caller is in, with unread counts. |
| POST | `/threads` | Open or reuse the thread for a course. Needs the Pro chat permission. |
| GET | `/threads/{id}/messages` | History, newest-last. `take`, `before`. |
| POST | `/threads/{id}/read` | Mark the other side's messages read. |
| GET | `/directory` | People the caller may start a conversation with. `q`, `take`. |
| POST | `/threads/direct` | Open (or reuse) a conversation with someone from the directory. `{ userId }`. |

Reach is role-scoped. Admins (`ManageUsers`) reach everyone; a creator holding
`ChatWithEnrolledStudents` (Pro) reaches only the students enrolled in their own courses, and
gets `403 not_your_student` for anyone else. A creator on Free gets `402 upgrade_required`;
students get `403` and reach creators through a course instead. `/threads/direct` reuses any
existing thread for the pair — including a course thread — rather than opening a second
conversation beside it.

A thread records who opened it (`CreatedById`). An empty thread is listed only for that
person: looking somebody up must not make a conversation appear on their side before anything
has been said.

A thread holds two participants and an optional course. The usual thread is student ↔ creator
and carries the `CourseId` that authorises it; an admin direct message has none. The pair is
stored in a fixed order, so one conversation cannot exist twice under swapped participants,
and two partial unique indexes enforce that for course threads and direct threads separately
(a single index over a nullable column would not, since Postgres treats NULLs as distinct).

## Live classes — `/api/live-classes`

`GET /all` is the administrator's view: every class that has not finished, whoever hosts it,
gated on `ViewPlatformAnalytics` (403 for anyone else). It is a separate endpoint rather than
a flag on `GET /` because the two answer different questions — that one is "what am I part
of", which for an administrator is always nothing, and this is "what is running right now".
Both apply the same read-time end rule, so a class past its scheduled finish never appears as
live just because nothing has written the status yet.

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/` | ✓ | Upcoming classes the caller may attend or hosts. |
| GET | `/{id}` | ✓ | One class. |
| GET | `/{id}/lobby` | ✓ | Who is currently in the room. |

Attendance is checked by one shared rule (`LiveClassAccess.CanAttendAsync`) used by every entry
point — both HTTP endpoints and `JoinRoom`/`PeekLobby` on the hub — so holding the room's URL is
never sufficient. The host and admins always pass; everyone else must be enrolled in the course
**and** hold `JoinLiveClass` (Pro). Enrolment is tested first, so a non-enrolled user is told
`403 not_enrolled` rather than being pushed to buy a plan that would not admit them either;
an enrolled user on Free gets `403 upgrade_required`.
| POST | `/` | `HostLiveClass` | Schedule. |
| POST | `/{id}/start` · `/{id}/end` | `HostLiveClass` | Host controls. |

## Subscriptions — `/api/subscriptions`

| Method | Path | Purpose |
|---|---|---|
| GET | `/plans` | The three plans and their highlights. |
| GET | `/matrix` | The full role/permission/tier matrix the server enforces. |
| GET | `/mine` | The caller's active subscription. |
| POST | `/change` | Switch plan. Returns a new token with updated claims. |

## Uploads — `/api/uploads`

`multipart/form-data`, field name `file`. Returns `{ url, fileName, sizeBytes, contentType }`.

| Path | Permission | Accepts | Limit |
|---|---|---|---|
| `/video` | `ManageOwnCourses` | mp4, webm, ogg, mov | 2 GB |
| `/pdf` | `ManageOwnCourses` | pdf | 50 MB |
| `/image` | ✓ | png, jpeg, webp, gif | 8 MB |
| `/voice-note` | `SendVoiceNote` | webm, ogg, mpeg, mp4, wav | 25 MB |

## Admin — `/api/admin`

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/stats/signups` | `ViewPlatformAnalytics` | Registrations and enrolments bucketed over time, plus the role split of accounts registered inside the same window. `range` = `week` (last 7 days) \| `month` (Jan–Dec this year) \| `year` (last 4 years). Buckets are UTC; an unknown range falls back to `week`. One call feeds both overview charts. |
| GET | `/stats` | `ViewPlatformAnalytics` | Includes the role split (`students`, `creators`, `admins`) behind the overview donut. | `grossRevenue` is `SUM(enrollments.AmountPaid)`; `proMonthlyRevenue`/`ultimateMonthlyRevenue` are recurring monthly, at list prices. |
| GET | `/users` | `ManageUsers` | Paged: `q`, `role`, `page`, `pageSize` (default 20, max 100). |
| POST | `/users/{id}/active` | `ManageUsers` | |
| POST | `/users/{id}/tier` | `ManageSubscriptions` | |
| GET | `/plans` | `ManageSubscriptions` | The three plans with their configured price, subscriber count and earned MRR. |
| PUT | `/plans/{tier}` | `ManageSubscriptions` | Set a tier's monthly price. `{ monthlyPrice, currency? }`. |
| GET | `/courses` | `ManageAllCourses` | Paged + filtered: `q` (title, category or creator), `published`, `page`, `pageSize`. |
| POST | `/courses/{id}/published` | `ManageAllCourses` | |

Both listings return `PagedResult<T>` — `{ items, total, page, pageSize }` — the same shape as
the public catalogue, so the client derives its page count from the size the server actually
used rather than repeating the constant.

## Hubs

### `/hubs/chat`

Client → server: `JoinThread(threadId)`, `LeaveThread(threadId)`, `SendMessage(request)`,
`Typing(threadId, isTyping)`, `MarkRead(threadId)`, `CallUser(threadId)`,
`SendSignal(threadId, payload)`, `EndCall(threadId)`.

Server → client: `MessageReceived(message)`, `ThreadBumped(threadId, message)`,
`TypingChanged(threadId, userId, isTyping)`, `MessagesRead(threadId, userId)`,
`IncomingCall(threadId, callerId, callerName, callerAvatar)`,
`SignalReceived(threadId, fromUserId, payload)`, `CallEnded(threadId, userId)`.

### `/hubs/live-class`

Client → server: `PeekLobby(classId)`, `JoinRoom(classId)` → the peers already present,
`LeaveRoom(classId)`, `SendSignal(classId, targetConnectionId, payload)`,
`UpdateMediaState(classId, micOn, cameraOn, screenSharing)`, `SendRoomMessage(classId, body)`.

Server → client: `PeerJoined(member)`, `PeerLeft(connectionId, userId)`, `SignalReceived(signal)`,
`PeerMediaChanged(connectionId, userId, micOn, cameraOn, screenSharing)`, `RoomMessage(message)`,
`ClassStarted(classId)`.

Signal payloads are JSON strings: `{ type: 'offer'|'answer'|'ice'|'bye', ... }`.
