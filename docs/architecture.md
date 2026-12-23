# Architecture notes

## Layering

```
CourseBridge.Api            controllers, SignalR hubs, auth, DTOs
        │ depends on
CourseBridge.Infrastructure EF Core DbContext, configurations, migrations, RBAC seed, hashing
        │ depends on
CourseBridge.Domain         entities and enums, no dependencies
```

The Domain project references nothing, so the permission enum and the entity shapes stay free of
EF and ASP.NET concerns. Infrastructure owns persistence; the API owns transport.

## Authorization

`Permission` is an enum in the Domain. `RbacSeed.Matrix` maps `(role, permission, minimumTier)`
triples and is both seeded into `role_permissions` and used at runtime by `RbacSeed.Resolve`.

On sign-in, `AccessService` resolves the user's highest active subscription tier (expired rows
silently fall back to Free) and the permissions that follow. `TokenService` stamps each one into
the JWT as a `cb:perm` claim.

`PermissionPolicyProvider` builds an authorization policy on demand for any policy name shaped
`perm:<PermissionName>`, so `[RequiresPermission(Permission.HostLiveClass)]` works without
registering policies up front. `PermissionHandler` just checks for the matching claim.

Because permissions are claims, changing a plan must reissue the token — `SubscriptionsController.Change`
returns a fresh `AuthResponse` for exactly that reason. The trade-off is that an admin-driven tier
change takes effect on the user's next refresh (at most 15 minutes), not instantly.

## Token lifecycle

```
POST /api/auth/login { email, password, rememberMe }
  → access token (15 min, response body, held in memory)
  → refresh token (hashed in DB; raw value in an HttpOnly cookie on /api/auth)
        rememberMe: true  → persistent cookie, 30 days
        rememberMe: false → session cookie, 1 day server-side

401 on any call → client calls POST /api/auth/refresh once, retries the original
  → old refresh token is revoked, a new one issued (single-use rotation)

App boot → POST /api/auth/refresh. Succeeds only if the cookie survived,
           which is what makes "remember me" visible to the user.
```

Only the SHA-256 hash of a refresh token is stored, so a database leak does not yield usable
tokens. Concurrent 401s share one in-flight refresh promise on the client, so rotation is not
raced.

## Registration state machine

`RegistrationSession` holds an in-flight sign-up. No `User` row exists until the last step.

```
start    → row created, OTP hashed, 10 min expiry        (email must be unused)
verify   → constant-time hash comparison, max 5 attempts
resend   → new OTP, attempts reset, max 3 resends
complete → requires OtpVerified; writes User + Free Subscription; marks session complete
```

Starting again for the same address deletes any earlier unfinished session, so a user who
abandons the wizard is never locked out by a stale row.

## Realtime topology

### Chat hub

Every connection joins a `user:{id}` group, so a call can ring a user on whatever page they have
open. Opening a conversation additionally joins `thread:{id}` for message fan-out.

That server-side addressing is only half of it: the *client* has to be listening too. The
connection therefore lives in `RealtimeProvider`, mounted as a layout route around every
authenticated page, rather than in the chat page. One connection for the session, shared through
context — the chat page consumes it instead of opening a second.

Incoming calls are handled entirely in the provider:

```
IncomingCall ──▶ provider state ──┬─▶ prompt rendered above the current page
                                  ├─▶ ringtone (Web Audio, no asset file)
                                  ├─▶ tab title flashes for backgrounded tabs
                                  └─▶ desktop notification, only when the page is hidden
```

The desktop notification fires only when `document.visibilityState === 'hidden'` or the window
has lost focus — the in-app prompt already covers a visible tab, and doubling up is noise. It
carries a fixed `tag`, so a second call replaces the first rather than stacking, and clicking it
focuses the window and answers. Permission is requested from a control in Settings rather than
on page load, which browsers penalise and users reject; the user also gets a separate on/off
preference, so they can mute notifications without revoking the browser grant.

The ringtone is synthesised rather than shipped as an audio file. Browsers block audio until the
page has had a user gesture, so the audio context is primed on the first click or keypress
anywhere in the app; by the time a call arrives it is already running. Every audio path is
wrapped in try/catch — if the device or the autoplay policy refuses, the call still rings
visually.

Thread membership is checked on every operation by `ChatAccess`, which the controller and the hub
share — the hub is not a privileged back door. Tier gates are enforced in the hub too: text needs
the Pro chat permission, voice notes additionally need the Ultimate one.

### Live-class hub

`JoinRoom` returns the peers already present *before* adding the caller, which gives the mesh a
clean rule with no glare: **the joiner offers, the incumbents answer.**

```
A in room.  B joins → B receives [A], B creates offer → A
                      A receives PeerJoined(B), waits
C joins → C receives [A, B], offers to both
```

### Ending a class

A class has no natural "end" event: the host flips it to Live by joining, but closing the tab
writes nothing, so the stored status alone cannot be trusted. Two mechanisms keep it honest:

- **Read-time truth.** `LiveClass.IsOver(now)` treats any class past `ScheduledFor + DurationMinutes`
  as finished regardless of its stored status. The listing filter and the DTO mapper both use it,
  so the API never advertises a finished class as live, even a second after it ends.
- **`LiveClassSweeper`**, a hosted service running every minute, converges the database: it marks
  overdue classes Ended and clears their presence rows. It allows a 10-minute grace for an idle
  class (one legitimately running a little over) and a 2-hour hard stop for one that still has
  people connected, so a live session is never cut off mid-sentence.

The listing narrows in SQL on the start time, then applies the exact end-time rule in memory —
the end depends on a per-row duration column, which does not translate cleanly through LINQ.

Presence is a `ConcurrentDictionary` in `LiveClassPresence`, deliberately in-process. It tracks
connections rather than users, so a second tab does not mark someone absent when one closes.
`live_class_participants` mirrors it in the database for the lobby endpoint and for history.

### WebRTC

Signalling is SignalR; media is peer-to-peer. `lib/webrtc.ts` holds the shared peer-connection
setup for both the 1:1 call and the mesh.

ICE candidates that arrive before the remote description is set are queued and flushed after —
without that, the first candidates of a fast connection are dropped and setup stalls.

Screen sharing uses `RTCRtpSender.replaceTrack`, which swaps the outgoing video track on every
peer connection without renegotiating.

## Progress tracking

```
LessonPlayer  ──every 10s, on pause, on tab-hide, on unmount──▶  POST /enrollments/{id}/progress
```

The server takes `max(stored, reported)` so seeking backwards cannot lose progress, and marks a
lesson complete at 95% of its runtime or on an explicit request. When every lesson is complete the
enrolment is stamped `CompletedAt`.

Lesson runtime is read from the uploaded file in the browser, so the percentages reflect the real
video rather than a number somebody typed.

## Media access control

`Mapping.ToDto(lesson, progress, includeMedia)` withholds `videoUrl` and resources from users who
are neither enrolled nor the owner, unless the lesson is marked a preview. The paywall is applied
when the DTO is built, so an unenrolled user never receives the URLs in the first place.

Uploaded files are served as static content. `LocalFileStorage.Delete` resolves the full path and
refuses anything that escapes the uploads directory.

## What "course revenue" counts

The admin dashboard's revenue tile is `SUM(enrollments.AmountPaid)` — the money that enrolments
actually brought in, not the list value of the paid catalogue.

`AmountPaid` is written once, when the enrolment row is created, from the course's price at that
moment. Snapshotting it rather than joining to the live price means a creator changing their
price never rewrites history, and a course that later becomes free keeps the revenue it earned.

Subscription income is reported separately, per tier, as **monthly recurring revenue**:
`active subscribers x list price`. There are no invoice records to total, so a historical figure
would be guesswork; MRR is well defined from current state. Prices come from `PlanCatalog`, the
single source the public plans endpoint also reads, so the two cannot drift apart.

The enrolment figure deliberately does not include:

- **Subscription income**, which is the separate per-tier MRR above.
- **Anything a payment provider would subtract** — refunds, chargebacks, processor fees. It is
  gross by name and by nature. Since enrolment currently succeeds without a payment step, the
  figure is notional until a provider is wired in.

## Charts

`BarChart` is hand-rolled SVG-free markup rather than a charting dependency: one series,
one form, and full control of the theme tokens for a fraction of the bundle.

It follows a fixed mark spec — bars capped at 24px with a 4px rounded cap and a square
baseline, a 2px surface gap between neighbours, solid hairline gridlines one step off the
surface, and no value printed on every bar (the y-axis and the hover tooltip carry those).
A single series means no legend: the card title names what is plotted.

The fill is **not** the brand teal. `#0F766E` fails the chroma floor as a large fill — it
reads grey rather than as data — so the chart uses `#0D8F80`, the same hue family stepped up
in chroma, which passes the lightness band, chroma floor and contrast checks against a white
surface. Re-run `validate_palette.js` before changing it.

Both overview charts share one time range and **one request**: the range control sits on the
row above them, and `/stats/signups` returns the buckets and the role split for the same
window, so the two cards can never disagree about which period they are showing. The switch
inside the bar card picks which measure is plotted from buckets already in hand — no refetch.

`BarChart` plots one or two series over shared buckets; the checkboxes above it pick which,
and each carries its series colour so they double as the legend. Both series share **one**
y-axis — they are the same unit, and a second scale would make the two sets of bars silently
incomparable.

Those two series are **not** two greens, despite that being the obvious choice. Every
light-green/green pair fails one of two checks that pull in opposite directions: light enough
to read as "light green" drops contrast against the white card below 3:1, and dark enough to
clear contrast puts the pair under the normal-vision floor (ΔE 11.8 at best, against a floor
of 15 — "hard to tell apart even with full colour vision", and explicitly not excusable by
secondary encoding). Teal `#0D8F80` and ochre `#B8761F` pass everything (ΔE 19.6 normal,
11.4 protan, 23.0 tritan) and reuse hues already validated for the donut.

`DonutChart` carries the part-to-whole case — three roles, well inside the <=6 segments a
donut can hold. Segments are stroke arcs separated by a 2px surface gap rather than borders,
the centre reads the hovered slice (falling back to the total), and the legend names every
slice beside its swatch, count and share so identity never rests on colour alone.

Its three hues — `#0D8F80` teal, `#B8761F` ochre, `#7C5CBF` violet — were chosen by running
the validator over candidate sets and keeping the one with the widest colour-blind
separation (worst adjacent pair ΔE 11.4 protan / 11.8 tritan, normal-vision floor 19.6). An
earlier candidate using a blue-grey failed both the chroma floor and the normal-vision floor.

Both charts animate in on mount and replay whenever their data changes — switching the time
range, or toggling a series. Bars grow from the baseline and arcs sweep out from nothing,
staggered so the chart resolves left-to-right rather than all at once, on an ease-out curve
that is quick at the start and settles gently.

`useChartEntrance` drives it: the marks render collapsed for one painted frame, then at full
size, and a CSS transition covers the gap. Two `requestAnimationFrame` calls are needed, not
one — with a single frame the browser batches both styles into the same paint and nothing
moves.

It honours `prefers-reduced-motion`. When the viewer asks for reduced motion the hook
returns "entered" immediately and no transition is declared at all, so the charts simply
appear at their final size; only the hover feedback keeps its transition. The media query is
watched rather than read once, so changing the setting takes effect without a reload.

Tooltips flip below the bar cap when a bar exceeds ~72% of the plot height, so a tall bar
cannot push its tooltip out over the controls above the chart, and the end bars pin their
tooltips inside the card. Values are also exposed in a visually-hidden table, since nothing
is labelled directly on the marks.

## Plan pricing

Plan **names and feature lists are product copy** and stay in `PlanCopy` in code. Plan
**prices are configuration** and live in the `plan_prices` table, editable by an admin
holding `ManageSubscriptions`. Everything that quotes a price — the public plans endpoint,
a new subscription's snapshot, the admin revenue tiles — reads it through `PlanService`, so
one edit moves all of them together and none of them can disagree.

`Subscription.MonthlyPrice` snapshots what the subscriber was actually sold, exactly as
`Enrollment.AmountPaid` does for courses. Without it, raising a plan's price would
retroactively inflate what every existing subscriber is counted as paying: MRR is summed
from the snapshots, not from `activeCount x current list price`. The migration that
introduced the column backfills existing rows from the seeded prices, so the figures were
continuous across the change.

The Free tier's price is zero by definition rather than by configuration — `PriceOfAsync`
short-circuits it and the admin endpoint refuses to set it.

## Platform configuration

Three things used to be compiled in and are now data an administrator owns.

**The permission matrix.** `role_permissions` was seeded but never read at runtime -
`RbacSeed.Resolve` consulted a C# array, so moving a capability between plans meant a code
change. `PermissionMatrix` now reads the table, cached for ten minutes and invalidated on
every write. This is the lever that turns three fixed bundles into packaging you can
experiment with.

**Operational settings.** `platform_settings` is one key/value table rather than a column per
knob, so adding a setting is a line in `SettingCatalogue` instead of a migration. Each
definition carries its own bounds, which the API enforces and the admin screen renders from -
there is no second copy of "the OTP lifetime must be 2-60 minutes" to drift. Values are
cached because several sit on hot paths (every upload, every progress ping).

**Course categories.** Previously a seven-item array in the course editor, so the API accepted
any string a client sent. Now a table with ordering and an active flag. Courses still store
the category by name, so a rename updates them in the same transaction.

Two snapshot columns protect history from configuration changes, following the pattern
`Enrollment.AmountPaid` already set: `Subscription.MonthlyPrice` for plan prices, and
`Enrollment.PlatformFee` / `CreatorEarnings` for commission. Changing the commission rate
never rewrites what a creator already earned.

Free-tier limits are enforced server-side at the point of action — enrolment count when
enrolling, published-course count when publishing — and return `402` so the client can offer
the upgrade. Zero means unlimited.

## The configuration change log

`UpdatedBy`/`UpdatedAt` columns answer "who last touched this". They cannot answer "what was
the commission in March" or "who dropped the upload limit, and from what". `configuration_changes`
can: every write to a permission, setting, plan price or category appends a row carrying the
area, a human label, the old and new values, the actor and the timestamp.

Three deliberate properties:

- **Append-only.** No endpoint updates or deletes a row. Reversing a change writes a second
  entry rather than removing the first, so the history reads as what actually happened.
- **The actor's name is copied in**, not only referenced. The foreign key is `SetNull` so a
  deleted account does not take the record with it — an audit trail that forgets who did
  something is not much of an audit trail.
- **Writes are best-effort.** `ConfigAuditLog` swallows and logs its own failures: a problem
  recording an action must never be the reason a legitimate configuration change is refused.

No-op writes are skipped, so saving a field without changing it does not pad the log.

## Publishing review

Creators used to set `IsPublished` and be live immediately. They now submit, and an
administrator reads the course lesson by lesson before anything reaches students.

`IsPublished` is no longer a creator-settable field: it is a consequence of
`ReviewStatus == Approved`. A creator asking to publish — on create, on update, or through
`/submit` — moves the course to `PendingReview` instead. Admins bypass this, since somebody
has to be able to publish without reviewing themselves.

Feedback is a thread of `CourseReviewNote` rows, each optionally attached to a lesson, rather
than a single field the next reviewer overwrites. A creator resubmitting can see exactly what
was asked for last time, and the reviewer can see whether this is the first pass or the
fourth. `TimesReturned` counts review rounds on the course itself rather than being derived
from the notes, because one decision can carry several notes.

`moderation.require_review_on_edit` closes the obvious hole in approve-once: a creator could
be approved and then swap the content. With it on, a material edit to a published course
unpublishes it and returns it to the queue.

"Material" is deliberately narrow — title, summary, description, and any lesson change. Price,
category, prerequisites and artwork are presentation and do not invalidate an approval, so
fixing a typo in the price does not pull a live course down. Admin edits never trigger it: an
admin editing a course has already seen it.

It ships **off**. Turning it on is a real trade: every edit, however small, costs the creator
a trip through the queue. That is the right default to leave to the operator rather than
impose, which is why it is a setting and not a behaviour. The queue flags these as
`reviewedBefore` so a reviewer knows they are looking at a change, not a first submission.

A reviewer always sees full lesson media, published or not — `ToDto(..., includeMedia: true)` —
which is the one place that bypass is correct, since inspecting the content is the job.

Taking a live course down keeps existing students' access: `IsPublished` goes false, which
removes it from the catalogue and blocks new enrolments, while the enrolment rows stand.

## User settings

Two different things live under Settings and they are kept apart on purpose.

**Account actions** — changing a password or an email address — are one-shot operations with
their own endpoints under `/api/account`, their own confirmation email, and a re-entered
password. They are not "preferences" and must never be batched into a save-everything form
where a stray click could change the sign-in identity.

**Preferences** are stored state: `user_preferences`, one row per user, read and written as a
whole object. The row is created lazily on first read with the defaults in the entity, so no
backfill was needed for existing users and no reader has to handle a missing row — `PeekAsync`
returns a defaults instance rather than null.

### Why the email change sends the code to the new address

The alternative — mail the old address to approve — proves the user still controls the account
but says nothing about whether the new address exists. A typo would then move the account to an
unreachable mailbox and lock the user out of their own sign-in. Sending to the new address
proves deliverability before anything changes, and the old address is told afterwards so a
takeover is still visible to its owner. The password is required on top, because an unattended
open session should not be enough to move an account.

### Review visibility is a server concern

`ReviewVisibility` is applied in the mapping layer, not the client. A client-side mask would
still ship the real name in the JSON, so anyone with the network tab could read it — which is
precisely what a user choosing "Anonymous" is trying to avoid. The avatar goes with the name,
since a stable avatar URL identifies a person just as well. The one exception is the author's
own view of their own review, which always shows their real name so they can recognise it.

The control offers three states rather than a two-way switch. Showing your full name is the
default and has to stay reachable, so a binary Anonymous/Initials toggle would have nowhere to
put it; the panel renders the user's own name under each option and previews the finished row.

### Notification email

`NotificationMailer` owns the optional, event-driven mail. Each method names the preference flag
that gates it, looks the recipient up, and sends — all inside a try/catch that logs rather than
throws. This is deliberate: the mail is sent *after* the triggering action has been committed,
so a dead SMTP server cannot roll back a moderation decision or a scheduled class.

Security mail — a password change, an email change — does not go through it and has no flag.
Letting a user switch off the one message that tells them their account was taken over would be
an own goal.

Class times are written in the recipient's own `TimeZoneId`, resolved per recipient inside the
mailer, because a start time read in the wrong zone is worse than no start time at all. The same
preference drives `useZonedTime()` in the client, which is a hook rather than a bare formatter so
the pages showing class times re-render when the preference loads.

### Password reset and account enumeration

The reset flow is the only unauthenticated endpoint that takes an email address and acts on it,
which makes it the natural place to ask "is this person a user here?". Every response is shaped
so the answer is unavailable.

`start` returns `200` and a request id unconditionally. An address with no active account gets a
freshly generated GUID matching no row, so the client cannot tell the difference and the next
step behaves the same way for both. `verify` collapses four distinct failures — no such request,
expired, too many attempts, wrong code — into one identical response.

That last point cost a round of rework. The first version reported `"That code is not right. 4
attempt(s) left."` for a real account and `"That code has expired."` for the synthetic id: two
calls, and you knew whether an address was registered. Losing the attempt counter is a small
usability cost for closing it, and the user can always start again.

The reset token exists so the code can be checked before the password is asked for. It is 32
random bytes, returned once in plaintext and stored only as a hash, single-use (the row is
marked completed), and bounded by the request's own expiry. Completing a reset revokes every
refresh token the user has, since the reason to reset is usually that someone else may know the
old password.

The resend is the same `start` call rather than an endpoint of its own, since superseding the
in-flight request is exactly what it already does. The 45-second cooldown lives on the server,
not just behind the disabled button: the endpoint is anonymous and emails whatever address it
is given, so a client-side timer alone leaves a mail-bombing tool pointed at any inbox. Inside
the cooldown the existing request id comes back and no mail goes out — the page already open
keeps working, and the response is still indistinguishable from a fresh send.

The registration wizard's OTP step got the same treatment as the reset flow, and for the same
reason. It already had a cap of three resends per session, which looked like enough until the
cap was tested against `register/start`: that endpoint supersedes any half-finished session for
an address, so restarting the wizard in a loop reset the allowance and the mail kept going. A
cap per session is not a rate limit when sessions are free to create. Both endpoints now share
one 45-second cooldown keyed on `RegistrationSession.OtpSentAt`.

`OtpSentAt` is a stored column rather than something derived from `OtpExpiresAt` minus the
lifetime, because the OTP lifetime is an admin-editable setting: deriving it would make the
cooldown silently wrong the moment somebody changed that value.

The email change takes the same 45-second cooldown, with one difference forced by what it does.
The other two flows mail an address that is already on file; this one mails an address the
caller has just typed in. Being authenticated does not help — an account is cheap, and the
target is whoever the attacker names. So the window is keyed on the user, not the address:
repeating the same address is a silent no-op that returns the request already in flight, while
naming a *different* address inside the window is refused outright with `429` and a
`Retry-After`. Rotating the target is precisely the behaviour a per-address cooldown would have
waved through.

The email change's resend is its own endpoint rather than a repeat of `start`, because `start`
requires the password and the page clears it as soon as the first code is away. Keeping it
around so a resend could replay it would mean a password sitting in component state for the
length of the flow — worse than the thing it would be protecting. Resending can only ever mail
the address that was approved when the change began, so there is nothing new to authorise.

`EmailChangeRequest` grew its own `OtpSentAt` for the same reason `RegistrationSession` did:
the cooldown has to key on when the *current* code went out, which moves on every resend, and
`CreatedAt` by definition does not.

## Extra profile details

Stored in `user_profile_details` (1:1, created on first save) plus `user_interests`
(many-to-many onto `course_categories`), with `User.ProfileCompletedAt` as the "have they
answered" flag. Kept off `User` because none of it is needed to sign in, enrol or teach — the
row may simply not exist, and the analytics columns can change without touching the table every
request path reads.

Two flags, not one. A platform setting (`profile.require_extra_details`) says whether the
platform is asking at all, so an administrator can turn it on and off without a deploy and the
change is audited like every other setting; `ProfileCompletedAt` records whether *this* person
has answered. Collapsing both into one boolean on the user would have meant a migration to
change the policy, and no way to turn the prompt off without wiping the record of who had
already answered.

### Required versus unskippable

The dialog cannot be dismissed while the setting is on, but only three fields are required.
That is not a compromise, it is the point: country, topics and goal feed recommendations and
the catalogue, so they are part of delivering the service. The rest is analytics, and
conditioning access on analytics data is both unfair and, under GDPR, a way to collect consent
that does not count as freely given. Optional fields are labelled, skippable, and several offer
"prefer not to say" — the response rate on an optional field inside a form already open is high
enough that little is lost.

`Modal` grew a `dismissible` prop for this rather than a second component. It is the only place
that uses it, and an ordinary modal a user cannot escape is a trap rather than a design.

### Closed lists

Every analytic field is an enum or a fixed list, validated server-side. Free text is the usual
mistake here: six months of "UK", "U.K." and "United Kingdom" produce three countries to a
`GROUP BY`, and no amount of charting repairs it afterwards. The wire format is the enum name,
so relabelling an option in the UI never silently re-buckets historical answers.

Interests point at the catalogue's own `CourseCategory` rows rather than a parallel tag list,
which is what makes stated-interest-versus-actual-enrolment answerable per category. Deleting a
category cascades the interests away: an interest in something that no longer exists is a
pointer to nothing, and the delete path already refuses while any *course* still uses it.

## Navigation by role

The sidebar filters on two things: a permission, and a role list. They answer different
questions, and conflating them caused the bug this section records.

`My learning` was offered to admins. It could never hold anything — an administrator has
`EnrollInFreeCourse`, `EnrollInPaidCourse` and `TrackOwnProgress` all false, and
`POST /api/enrollments/{id}` returns 403 for them — so the link led to an empty state by
construction, not by coincidence.

`Creator studio` is the more interesting case, because the fix is *not* to revoke the
permission. `CoursesController.CanManage` is "owner **or** admin", so every course-editing
endpoint sits behind `ManageOwnCourses`; taking it off the Admin role would have removed an
administrator's ability to act on a creator's course at all. The permission stays and the nav
item is role-filtered instead: capability is one question, what the product offers you is
another. The studio lists *your own* courses, which is not a thing an administrator has.

An administrator's Overview renders the admin console directly, so there is no separate
"Platform admin" entry — a second link to the page you are already on. The `/app/admin` route
is kept so existing links and bookmarks still resolve, and `AdminPage` reads its tab from the
query string, which is what makes both paths work.

Editing a creator's course is deliberately not offered from the admin Courses tab. Publishing
is the administrator's lever there: deciding what reaches students is their job, rewriting a
creator's words is not.

### Live-class oversight

`Online classes` is not in an administrator's sidebar, for the same reason `My learning` is
not: `GET /api/live-classes` scopes to `HostId == userId || enrolled`, and an administrator
hosts nothing and cannot enrol, so the page was always empty. It was worse than empty, in
fact — `HostLiveClass` is granted to the Admin role, so the empty state invited them to
schedule a class for a course they do not have.

The capability underneath is real and stays untouched. `CanAttendAsync` admits an admin before
it checks enrolment or `JoinLiveClass`, which is deliberate: dropping into a running class to
see what is being taught is a moderation job. What was wrong was the route to it, not the
right.

So the admin console grew a `Live classes` tab backed by `GET /api/live-classes/all`. The
existing endpoint could not answer it — scoping is baked into its `WHERE` — and widening it
with a flag would have made one endpoint mean two different things depending on who called.
The tab splits what is running now from what is coming up and links straight into the room.

## Reporting

The platform had moderation only *before* publication. A course that turned abusive once
approved, a defamatory review, a creator using chat to harass - none of those had a route to
an administrator except somebody happening to see it. `Report` closes that.

The target is a **type plus a bare id**, not four nullable foreign keys. That trades a
referential guarantee for two things worth more here: a new reportable kind costs no
migration, and a report about something that has since been deleted survives - which matters,
because the usual outcome of a good report is that the thing stops existing. `TargetLabel` is
copied in for the same reason; a queue of unresolvable ids cannot be worked.

One report per person per thing, enforced by a unique index rather than only a check, so a
race cannot slip a duplicate past. The queue carries `reportsOnTarget` instead, because three
people flagging one course is a different situation from one person doing it repeatedly, and
only the first of those should be expressible.

Resolving is Dismissed or ActionTaken - never back to Open. Both are outcomes; what the queue
needs to record is that somebody looked, who, and what they concluded.

## Admin money

`Payouts` reads `AmountPaid`, `PlatformFee` and `CreatorEarnings` straight off the enrolment
rows. Those were snapshotted at the moment of sale precisely so that editing the commission
rate later cannot rewrite what a creator earned, and the screen must honour that - deriving
the split from today's rate would undo the whole point of storing it.

Two things the screen is careful to say out loud. These are **earnings, not payments**: no
payment provider exists, so nothing here records money sent. And the historical rows show a
zero platform fee, which is correct rather than broken - the migration that introduced
commission backfilled existing sales as `CreatorEarnings = AmountPaid, PlatformFee = 0`, since
a fee nobody agreed to cannot be invented retroactively.

### Why there is a ConfirmDialog

Every destructive action in the app sat behind `window.confirm`, and one behind
`window.prompt`. Those are not dependable: embedded, sandboxed and some privacy-hardened
browser contexts suppress them, and a suppressed `confirm()` **returns false rather than
throwing**. So `if (!confirm(...)) return` silently does nothing, the button appears dead,
and no error reaches the console or the server. Seven call sites were affected - deleting a
course, removing a lesson, deleting a category, removing a review or a reply, and resolving
a report.

The bug outlasted a test because the test stubbed `window.confirm` to return true, which
mocked out precisely the thing that was broken. A verification that replaces the suspect
component with a working one proves nothing about the suspect.

`ConfirmDialog` is a normal in-app modal, so it behaves the same everywhere, can carry a
real explanation rather than one line of text, and supports the note-collecting case that
`prompt` was doing. Nothing in the app calls the native dialogs any more.

### Playing a lesson outside the learn page

`LessonVideoModal` covers the two cases where someone watches a lesson without being
enrolled: a free preview, and an administrator reviewing a submission.

Neither needed an API change, which is the point worth recording. `Mapping.ToDto` already
returns `VideoUrl` when `includeMedia || l.IsPreview`, so a preview carries its video for
anyone; the moderation endpoint passes `includeMedia: true`, so a reviewer gets every
lesson. The media rules were right and only the UI was sending people elsewhere to use them.

The course page previously linked a preview lesson to `/learn/{id}`, where `LearnPage` checks
`course.enrollment` and renders "You are not enrolled" - so the one lesson a visitor was
allowed to watch was the one that bounced them. The modal is also why `Modal` gained an `xl`
size: `lg` is `max-w-2xl`, which is narrow for video.

`resolveMedia` had been copy-pasted into three files and is now `lib/media.ts`, since the
modal needed a fourth copy otherwise.

## Video streaming

The platform serves lesson video as progressive MP4 over HTTP range requests. The browser
asks for byte ranges as it plays, so memory holds a buffer rather than a file. ASP.NET's
static file middleware already answered ranges correctly - `Accept-Ranges: bytes`, accurate
`Content-Range`, arbitrary offsets - so the transport was never the problem.

The problem was the files. An MP4 keeps its index in a `moov` atom, and a player can decode
nothing until it has read that index. Phones and screen recorders write `moov` **after** the
media, because the final table is only known once recording stops. For such a file, range
requests are useless: the browser must fetch all the way to the end to find the index before
it can play the first frame. The uploaded sample here was 6.7 MB of which 100% had to arrive
before anything appeared.

`Mp4FastStart` rewrites those files so the index comes first. Nothing is re-encoded - the
`mdat` payload is copied byte for byte, verified by hash - but every chunk offset in `stco`
and `co64` points at an absolute file position, so moving the media invalidates all of them
and each must be shifted by the length of the relocated index. Getting that wrong produces a
file that looks right and plays as garbage, which is why the remux writes to a temporary file
and only replaces the original on success, and why any parse failure leaves the upload
untouched.

It runs on upload, and `VideoFastStartSweeper` repairs anything uploaded before it existed,
once at startup and off the startup path. Normally it reads a few bytes per file and skips.

This is done in-process rather than by calling ffmpeg, which is not installed on this
machine. That also sets the limit of what is here: **this is progressive download with range
requests, not adaptive bitrate streaming.** There is one quality, chosen by whatever the
creator uploaded, and a viewer on a poor connection waits rather than dropping to a lower
rendition. HLS or DASH - segmenting into chunks with a manifest and several bitrates - needs
a transcoding pipeline, which means ffmpeg, somewhere to run it asynchronously, and storage
for every variant. That is a service, not a function.

On the client the player sets `preload="metadata"`, so opening a course with five lessons
costs five sets of headers rather than five videos, and bytes are only pulled once somebody
presses play.

## Object storage

`IFileStorage` has two implementations, chosen by the `Storage:Provider` setting.
`LocalFileStorage` writes under `wwwroot/uploads`, which is the default so the project runs
with nothing else installed. `S3FileStorage` talks to any S3-compatible store - written
against Garage, and verified against MinIO, which speaks the same subset.

Media bytes stop passing through the application entirely. The store answers byte-range
requests itself, so a lesson still streams in chunks while the API only ever hands out a
URL. That is strictly better than serving from `wwwroot`, where every byte of every video
went through the web server.

Three details that are easy to get wrong:

**Path style.** Garage and MinIO expose buckets as a path on one host; only AWS wants the
bucket as a subdomain. `ForcePathStyle` defaults to true for that reason.

**Payload signing.** Garage rejects the streaming chunked signature the AWS SDK sends by
default, so the obvious fix is `DisablePayloadSigning`. The SDK then refuses to send over
plain HTTP, because that would leave the body unauthenticated on the wire - and it fails as
an exception at the first upload, not at startup. `SkipPayloadSigning` therefore applies the
flag only when the endpoint is HTTPS. This was found by testing against a real server;
reasoning about it alone would have shipped a configuration that throws on first use.

**The remux still has to happen.** `Mp4FastStart` needs to seek around a file and a
`PutObject` wants a known length, so an upload is buffered to a temp file, remuxed there,
then sent. The startup sweeper that repairs older videos is local-only - with S3 there is no
filesystem to walk, and anything uploaded before the remux existed needs a one-off migration
instead.

A misconfigured S3 provider throws at startup rather than falling back to disk. Silently
writing to a container filesystem that the next deploy discards is the worse failure.

### Presigned media URLs

With `Storage:PresignMedia` on, lesson video and attachments come back as signed URLs that
expire. The bucket can then be private: an unsigned request gets a 403, so a leaked link
stops working rather than lasting forever. Signing is local HMAC work with no call to the
store, so doing it per DTO costs nothing worth measuring.

**Only lesson media is signed.** Avatars and cover art stay on stable public URLs. They are
meant to be seen, and a URL that changes on every page load can never be cached by a
browser - the cost there would far exceed the protection.

Three things this needed, each found by testing against a real server rather than by
reading documentation:

- **SigV4.** The SDK still emits the older SigV2 presigned form for some endpoints, and
  Garage rejects those outright. `AWSConfigsS3.UseSignatureVersion4 = true` is set before
  the client is built.
- **The scheme.** A presigned URL comes back as `https` even when the endpoint is plain
  HTTP, and the browser then cannot connect at all. The scheme is corrected afterwards,
  which is safe because SigV4 signs the host, path and query but never the scheme.
- **Lifetime.** Long enough to watch a lesson through. A browser requesting a later byte
  range against an expired URL gets a 403 and playback simply stops, so the default is six
  hours rather than minutes.

Range requests work against a signed URL exactly as against a public one, so streaming is
unaffected: verified at 206 with `Content-Range`, and in a browser seeking to 25 s in 16 ms
against a private bucket.

### Rejecting broken images

Image uploads are checked twice over, because the two failures are unrelated.

**The declared type proves nothing.** `file.ContentType` is whatever the client chose to
send, so the only check that was there would accept any bytes at all labelled `image/png` -
an ELF binary included, which was verified before this went in. The first few bytes are
sniffed instead and must agree with the declared type.

**A valid header does not mean valid pixels.** A PNG can carry a flawless IHDR - reporting
its dimensions to `file`, to `sips` and to the browser's `naturalWidth` - while its
compressed body is damaged. Every size and type check passes, the upload succeeds, and the
image renders as nothing. This cost real debugging time when a hand-built test fixture
turned out to be exactly that, which is why it is now refused at the door.

So PNG upload walks the chunks, verifies the CRC on each, and inflates the IDAT; that last
step is the one that catches a damaged body. JPEG is walked marker by marker and must carry
a frame header, a scan, and an end-of-image marker. WebP and GIF are checked for structural
consistency and a terminator. All four are bounded to 12,000 pixels a side, so a
decompression bomb is refused before anything tries to open it.

Video and PDF get the same treatment in `MediaValidator`. An MP4's top-level boxes are
walked: every box length must land inside the file, and both `moov` and `mdat` must be
present, so a truncated upload or one with no index is refused rather than stored and
discovered unplayable later. WebM and Ogg are recognised by their magic bytes only - their
containers are not walked. A PDF must open with `%PDF-` and carry `%%EOF` near the end.

Neither is a decoder, and the comment in the file says so: a container can be whole while
its codec payload is nonsense. Demuxing to prove otherwise needs ffmpeg, which is not here.
What these do catch is truncation, mislabelling and files that are not the format at all -
which is what actually arrives.

`ImageValidator` is deliberately dependency-free. A full decoding library would be stricter
still, but it is another package, another licence, and - for anything with native binaries -
another thing to fail on a platform it was not built for, which this project has already hit
more than once.

## Measuring time watched

`LessonProgress.SecondsWatched` is the furthest point reached in a lesson, not time spent -
it is written with `Math.Max`, so scrubbing backwards cannot lose ground. Summing it answers
"how much distinct content has this person seen" and nothing else. It cannot answer "how
long did they watch this month": re-watching adds nothing to it, and a lesson begun in
November and finished in December would count wholly towards December.

So `daily_watch` accumulates the genuine increment instead. On each progress ping the
difference between the new furthest point and the old one is added to today's row - one row
per person per day, which keeps the table small, makes a month a range scan, and leaves room
for streaks later. The upsert is raw SQL with `ON CONFLICT ... DO UPDATE`, because pings
arrive every few seconds and two in flight at once would otherwise race, the second
overwriting the first's addition rather than adding to it.

Verified against the behaviour that matters: watching to 120s, scrubbing back to 40s and
re-reporting, then watching on to 200s records **200 seconds, not 360**.

This only works forwards. Watch time before the table existed cannot be reconstructed, which
is why `LearningStats` carries `TrackingSince` - a short history is a fact about the feature
rather than about the learner, and the UI can say so.

### Modals are portaled, and do not blur

`Modal` renders into `document.body` rather than where it sits in the React tree. A
`position: fixed` overlay inside an ancestor carrying a transform is positioned against that
ancestor instead of the viewport - and this app wraps plenty of pages in framer-motion, so
that was a correctness bug waiting for the first modal opened from one. Being outside the
page subtree also means the dialog is no longer re-rendered by every parent render.

The backdrop lost its `backdrop-blur`. Blurring a full-screen overlay makes the compositor
re-capture and blur everything beneath it on every frame; it costs nothing on a fast machine
and is visibly slow on an integrated GPU or a large display, which is the usual cause of
"the app goes slow when a dialog opens". A slightly deeper solid scrim separates the dialog
just as well for no cost.

Measured honestly: frame timing in the development browser was already a clean 60fps with
modals open, so neither change is backed by a reproduction here. They are the two known
causes of that symptom, and removing them costs nothing.

### Course topics donut

Three categorical hues, and everything past them folds into "Other". Three is not an
arbitrary cap - it is where the palette validator stops passing. A fourth hue fails CVD
separation against one of the existing three in every candidate tried: a rose sits 3.0 ΔE
from the teal under deuteranopia, blues and violets collide with each other, and greens
collide with the teal. Shipping four would have meant shipping two a colourblind reader
cannot distinguish, so the tail is folded instead, which is what the guidance prescribes for
exactly this case.

The "Other" neutral deliberately fails the chroma floor - it reads grey because it is not
competing as a category - while still separating from all three hues at ΔE 10.1 under CVD
and 16.1 with normal vision. A single leftover category is named rather than hidden behind
"Other", since there is nothing to summarise.

The card hides itself below two topics. A ring of one colour says nothing a sentence does
not, and the palette only earns its complexity when there is something to compare.

### Learning-time trend

The overview plots watch time per course category over a trailing week, six weeks or twelve
months, picked from a dropdown. It reuses the donut's three hues and its "Other" fold, so a
category keeps its colour between the two charts on the same page.

Two things about the curve are deliberate. It is a *monotone* cubic rather than a plain
spline: a Catmull-Rom through these points overshoots, and on a watch-time chart that draws
dips below zero on the days nothing was watched - an impossible reading that the axis does
not even have room for. Fritsch-Carlson tangents cannot invent a turn the data does not
have. And the gridline steps come from a supplied list of time intervals (15m, 30m, 1h, ...)
rather than decimal rounding, which would otherwise put the axis at 17m and 33m.

Points sit at `i/(n-1)`, so the first and last land on the plot edges. The x-axis labels and
the hover hit areas are positioned from that same mapping rather than being laid out as
equal slices - equal slices line up only in the middle of the chart and are half a bucket
out at the ends.

#### Why `daily_watch` gained a course

The table was keyed `(UserId, Day)` and stored a bare second count, which is enough for "how
long have you watched" and useless for "watched on what". Attributing it after the fact is
not possible: the row does not say where the time went, and inferring it from lesson
progress reintroduces exactly the inaccuracy the table exists to avoid. So the key is now
`(UserId, Day, CourseId)` and the upsert carries the course.

The category is read through the course rather than copied onto the row. That is the
deliberate trade: recategorising a course moves its past watch time with it, which reads as
a correction rather than a rewrite, and avoids a denormalised column that drifts.

Rows written before this change named no course, so the migration deletes them - they would
all have taken `Guid.Empty` and failed the new foreign key. They were a running total with
no detail worth salvaging.
