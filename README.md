# CourseBridge

An edtech platform where courses, live classes and conversations with the creator live in one
place. React + TypeScript on the front, ASP.NET Core on the back, PostgreSQL underneath, and
SignalR carrying chat and WebRTC signalling.

```
coursebridge/
├── apps/
│   ├── api/                      ASP.NET Core 8 solution
│   │   └── src/
│   │       ├── CourseBridge.Domain/          entities + the permission enum
│   │       ├── CourseBridge.Infrastructure/  EF Core, migrations, RBAC seed
│   │       └── CourseBridge.Api/             controllers, SignalR hubs, auth
│   └── web/                      React 19 + TypeScript + Vite + Tailwind
├── infra/
│   ├── docker-compose.yml        PostgreSQL + Mailpit for local development
│   └── db/                       bootstrap scripts for an existing PostgreSQL server
└── docs/                         architecture and API notes
```

## Getting started

Requirements: **.NET 8 SDK**, **Node 20.19+**, and a **PostgreSQL 16** server.

### 1. Database

If you have Docker, the bundled stack provisions Postgres and a mail catcher in one step:

```bash
npm run db:up
```

If you already run PostgreSQL locally (no Docker), create the role and database once — you will
be prompted for your PostgreSQL superuser password:

```bash
./infra/db/setup.sh
```

Either way, apply the schema:

```bash
npm run db:migrate
```

### 2. Install and run

```bash
npm install
npm run dev
```

- Web: http://localhost:5173
- API + Swagger: http://localhost:5080/swagger
- Mailpit (sent OTP emails, if using Docker): http://localhost:8025

The API also migrates and seeds automatically on start-up in Development.

### 3. Sign in

The seeder creates one account per role and tier. The password for all of them is
`Password123!`.

| Email | Role | Plan | What it demonstrates |
|---|---|---|---|
| `student@coursebridge.app` | Student | Free | Catalogue, enrolment, progress; chat is gated |
| `student.pro@coursebridge.app` | Student | Pro | Live chat with creators, join live classes |
| `student.ultimate@coursebridge.app` | Student | Ultimate | Video calls and voice notes |
| `creator@coursebridge.app` | Creator | Pro | Course authoring, hosting live classes |
| `creator.ultimate@coursebridge.app` | Creator | Ultimate | Adds video calls with students |
| `admin@coursebridge.app` | Admin | — | Users, plans and the whole catalogue |

## How the pieces work

### Authentication

Email and password, with a short-lived JWT access token (15 minutes) held in memory and a
rotating refresh token in an `HttpOnly`, `SameSite=Lax` cookie scoped to `/api/auth`.

**Remember me** is what decides the cookie's lifetime. Ticked, the cookie is persistent and
lasts 30 days, so a browser restart still restores the session through a silent refresh on boot.
Unticked, it is a session cookie and dies with the browser. Refresh tokens are single-use and
rotate on every exchange.

### Registration is a four-step wizard

1. **Account type** — Student or Creator. Admin accounts are not self-serve.
2. **Email** — a six digit OTP is sent, and a `RegistrationSession` row is opened.
3. **OTP** — verified against a hash, with attempt and resend limits and a 10 minute expiry.
4. **Name, phone and password** — only now is the `User` row written, along with a Free
   subscription.

No user exists until the final step, so an abandoned sign-up leaves nothing behind. In
Development the API echoes the OTP in the response (and the UI shows it) so the flow is testable
without a mail server.

### Roles, plans and permissions

Three roles — Student, Creator, Admin — and three plans — Free (assigned at creation), Pro and
Ultimate. Permissions are not attached to the role alone: each row in the matrix says *this role
has this permission, from this tier upwards*. The matrix lives in
[`RbacSeed.cs`](apps/api/src/CourseBridge.Infrastructure/Persistence/RbacSeed.cs) and is seeded
into the database.

Most of how the platform behaves is configuration rather than code. An admin can repackage
which plan unlocks which capability, tune the operational thresholds (verification codes,
upload ceilings, lesson completion, live-class grace periods, platform commission, free-tier
limits) and manage the course categories — all without a deployment.

Courses are reviewed before they go live. A creator submits; an administrator reads the
lessons, their videos and their attachments, and either approves it, sends it back with
feedback against specific lessons, or refuses it. Nothing a creator writes reaches students
without passing through that.

Every configuration change is recorded in an append-only log — what changed, from what to
what, by whom and when — readable in the console and filterable by area.

Plan prices are set by an admin in the platform console rather than hardcoded, and each
subscription records the price it was sold at, so a price change never rewrites what existing
subscribers pay.

| Capability | Student | Creator |
|---|---|---|
| Browse, enrol, track progress | Free | Free |
| Rate and review an enrolled course | Free | Free |
| Reply to reviews on your own course | — | Free |
| Create and manage courses | — | Free |
| Live text chat (with emoji) | **Pro** | **Pro** |
| Start a conversation from search | — | **Pro**, own students only |
| Join online classes | **Pro** | — |
| Host online classes | — | **Pro** |
| One-to-one video calls | **Ultimate** | **Ultimate** |
| Voice notes | **Ultimate** | **Ultimate** |

Resolved permissions are stamped into the JWT as claims, and the API enforces them with
`[RequiresPermission(Permission.HostLiveClass)]`. A policy is built on demand for any permission
value, so there is no policy registration to keep in sync. Changing plan reissues the token, so
the UI updates immediately.

The client reads the same claims to decide what to render — gated surfaces show an upgrade
explanation rather than disappearing, so the path to the feature stays visible.

### Realtime

Two SignalR hubs, both authenticated (the token rides the query string, since WebSockets cannot
set an `Authorization` header):

- **`/hubs/chat`** — persisted 1:1 messages between a student and a creator whose course they are
  enrolled in, typing indicators, read receipts, voice notes, and the offer/answer/ICE exchange
  for a one-to-one WebRTC call.

  The connection is opened once for the whole signed-in app (`RealtimeProvider`), not by the
  chat page, so **an incoming call rings wherever the user is** — mid-lesson, browsing, anywhere.
  It arrives as a prompt above the page, a synthesised ringtone, a flashing tab title, and —
  when the window is behind something else — a desktop notification that answers the call when
  clicked. Permission for that is requested from Settings, never on page load.
Classes end on a schedule, not on a button: a host who closes the tab never writes an end time,
so anything past `ScheduledFor + DurationMinutes` is treated as finished on read, and a
background sweeper converges the stored status every minute.

- **`/hubs/live-class`** — the group classroom. `JoinRoom` returns everyone already present so the
  joiner can dial each of them; the room is a **full WebRTC mesh**. Also carries mic/camera state
  and a text side-channel. The pre-join lobby shows avatar bubbles of who is already in the room.

### Courses and progress

Creators build courses with lessons, each carrying a video, notes and optional PDFs. Uploads go
through `IFileStorage` (local disk today, a seam for S3 or Blob storage).

The player reports playback position every ten seconds and on pause, tab-hide and unmount. The
server keeps the furthest point reached — scrubbing backwards never loses progress — and
auto-completes a lesson at 95% watched. Completing every lesson completes the enrolment.

PDFs open in an in-app reader (react-pdf) in a tab beside the notes, with paging, zoom and a
full-screen mode. The pdfjs engine is lazy-loaded so it costs nothing on courses without
worksheets.

Deactivating an account unpublishes its courses and cancels its scheduled classes — nobody
should be able to buy a course, or wait for a session, whose creator has gone. Students already
enrolled keep access to what they signed up for.

A live class room cannot be entered by URL alone. One shared rule gates the HTTP endpoints and
the SignalR hub alike: the host and admins always get in, everyone else needs an enrolment in
the course plus the Pro plan. The room page refuses to start the camera until the server has
confirmed access.

### Ratings and reviews

The course page carries a star rating and written reviews. Only someone **enrolled in that
course** may post one, and a creator cannot review their own course — both are enforced server
side, not just hidden in the UI. One review per student per course, so posting again edits the
existing one rather than stacking duplicates.

Creators can post one public reply per review on their own course, shown indented beneath it
with a Creator badge. Replying is free — answering your own students should not sit behind a
plan.

The summary shows the average, a 5→1 histogram you can click to filter, and sorting by most
recent or by rating. Filtering states plainly what it is doing ("showing 1 of 2, the others are
hidden, not deleted") with a one-click way back, because a list that silently drops rows reads
like data loss. Averages also appear on the catalogue cards. Ratings are whole stars, 1 to
5, constrained by model validation and a database check constraint; the display supports
fractional averages, so 4.5 renders as four and a half stars.

### Signing in and getting back in

**Forgot password** is three steps from the sign-in page: your address, a six digit code, then
the new password. The responses are deliberately uninformative — an address with no account gets
exactly the same reply as one that has, at every step — so the flow cannot be used to find out
who is registered. Completing it signs out every device, and the code step is separate from the
password step so a mistyped code surfaces before you have thought one up. A code can be resent
after a 45-second wait, which the server enforces as well as the button.

### What an administrator sees

An administrator's Overview **is** the admin console — tabs for users, the review queue,
courses, plans and configuration — rather than a second link to the same page in the sidebar.
The learner overview is built around your own enrolments and authored courses, and an
administrator has neither: they hold no enrolment permission at all, so for them that page was
two empty states and a button they should not press.

They keep **Browse courses**, which is the only way to see the catalogue as a student sees it,
and lose **My learning**, **Creator studio** and **Online classes** — each of those lists
*your own* enrolments, courses or classes, and an administrator has none of them. Platform-wide
oversight of live classes lives in the admin console's **Live classes** tab instead, which
shows every class running or scheduled, whoever is hosting, and links into the room.

The console also carries **Payouts** (what each creator has earned, from the per-sale
snapshots), **Reviews** (every review, searchable and removable), **Reports** (what people
have flagged), and a per-user detail view opened by clicking a name on the Users tab. Admins do keep `ManageOwnCourses` — it is what
lets them act on a creator's course — but authoring is not their job, so the studio is not
offered. On the Courses tab their lever is publish and unpublish, not editing a creator's
words.

### Image uploads

Images are checked on arrival rather than trusted. The content type a browser sends is only
a claim, so the bytes are sniffed and must match it — a file renamed to `.png` is refused.
Beyond that the pixel data has to actually decode: a PNG with a valid header and a damaged
body passes every size and type check and then renders as nothing, so PNG chunk checksums
are verified and the compressed data inflated before anything is stored. Anything over
12,000 pixels a side is refused outright.

A rejected upload leaves the existing photo alone and says what was wrong, for example
*"That image is damaged (bad checksum in IDAT)."*

Video and PDF uploads are checked the same way. An MP4 has its boxes walked — every length
must land inside the file, and it must carry both an index and media data — so a truncated
or indexless video is refused at upload instead of failing to play later. A PDF must open
with `%PDF-` and end with `%%EOF`. Neither is a decoder: a container can be intact while its
contents are nonsense, and proving otherwise would need ffmpeg.

### Where uploads live

Local disk by default (`wwwroot/uploads`), so the project runs with nothing extra. Point
`Storage:Provider` at `S3` for any S3-compatible store — R2, Garage, MinIO, Ceph or AWS.

**Cloudflare R2** is what the committed defaults are tuned for. Four values per deployment,
the rest already correct in `appsettings.json`:

```
Storage__Provider=S3
Storage__ServiceUrl=https://<account-id>.r2.cloudflarestorage.com
Storage__PublicBaseUrl=https://media.<your-domain>
Storage__AccessKey=<R2 access key id>
Storage__SecretKey=<R2 secret access key>
```

Keys go in environment variables or user-secrets, never in `appsettings.json` — it is in git.

R2 bills storage and operations but **not egress**, which is what makes it the right home
for lesson video: serving the same file a thousand times costs nothing in bandwidth.

**Garage or MinIO** instead: the same five, plus `Storage__Region=garage` and
`Storage__DisablePayloadSigning=true`. Garage rejects the SDK's streaming signature, and
wants a region name it then ignores.

Add `Storage__PresignMedia=true` to serve lesson video and attachments as signed URLs that
expire, so the bucket can be private and a leaked link stops working. Avatars and cover art
stay on stable public URLs — they are meant to be seen, and signing them would defeat
browser caching for no gain. A signature also changes the URL on every request, so presigned
objects miss the CDN and each range request reaches the store; `PresignLifetimeMinutes`
(default 360) is the dial if that ever costs more than it protects.

`PublicBaseUrl` is the read address handed to browsers — an R2 custom domain, Garage's own
web endpoint, or a CDN in front of either. Media then streams straight from the store and
never passes through the API. A half-filled S3 configuration refuses to start rather than
quietly writing to a disk the next deploy throws away.

### Video delivery

Lesson video streams over HTTP range requests: the browser pulls byte ranges as it plays
rather than loading the file. The server already did this correctly — the problem was that an
MP4 recorded on a phone puts its index at the *end*, so a player has to download the whole
file before the first frame. Uploads are now rewritten with the index in front (nothing is
re-encoded; the media bytes are copied verbatim), and anything uploaded earlier is repaired
once at startup.

For the sample video that changed the bytes needed before playback from **6,771,457 to
11,550** — 0.17% of the file. The player also sets `preload="metadata"`, so a course page
with five lessons fetches five sets of headers, not five videos.

This is progressive download, not adaptive bitrate. There is one quality, and a viewer on a
poor connection waits rather than dropping to a lower rendition — see Known gaps.

### Watching a lesson without enrolling

Two places let someone play a lesson in a modal rather than being sent to the learn page.

A **free preview** on the course page plays in place. Previously it linked through to the
learn page, which then told a non-enrolled visitor they were not enrolled — the exact thing
a preview exists to let them skip.

A **reviewer** can play any lesson from the review screen. It used to open the raw file in a
new tab, which loses the feedback notes being written alongside it.

Neither case needed an API change: a preview lesson already carries its `videoUrl` for
anybody, and a reviewer already receives every lesson's media.

### My learning

Lists what you are enrolled in, filtered, sorted and paged server-side. Sorting defaults to
**last watched**, because this is the page you open to carry on. Each card names the next
unfinished lesson and links straight into the player rather than to the course page, and a
list view is available for when cards get heavy — the choice is remembered per device.

A header row shows time actually watched this month, active days, lessons done and courses
finished. "Watched" is real elapsed time, accumulated per day as you watch: re-watching the
same minute adds nothing. It could not be derived from existing progress data, which records
the furthest point reached rather than time spent, so it only counts from when the feature
was added.

### Reporting

Anyone signed in can flag a course or a review, with a reason and optional detail. Reports land
in the admin console's **Reports** tab, open first, showing how many people flagged the same
thing. Resolving is "dismissed" or "acted on", both with a note, both recorded against the
administrator who decided.

This is the platform's only moderation path for content that is *already live* — the review
queue gates publication and nothing watched what happened afterwards.

### Extra profile details

An optional form covering country, topics of interest, goal, and some background. An
administrator turns it on with a platform setting; anyone who has not answered is then asked
on their next visit, in a dialog they cannot dismiss.

Unskippable is not the same as all-mandatory. Country, topics and goal are required — those
feed recommendations and tell creators what people are asking for. Everything else is optional,
marked as such, and answerable with "prefer not to say". Age is collected as a band rather than
a date of birth, and all of it stays editable under Settings → Preferences → About you.

Topics reuse the catalogue's own categories, which is what makes the interesting report
possible later: stated interest against actual enrolment, per category — what people want that
nobody has built yet.

### Settings

Settings is three tabs, because an account action and a stored preference are different things
and should not share a Save button.

**Profile** is the public-facing record — photo, name, headline, bio.

**Security** holds the account actions. Changing the email address is two steps: the six-digit
code goes to the **new** address, so a typo cannot strand the account at an address nobody
reads, and the old address is notified once it has gone through. Both the email change and the
password change require the password again, and both send a confirmation email that cannot be
switched off. A password change offers to sign out every other device, on by default.

**Preferences** covers privacy, notification email, playback and time zone. Review visibility
is the interesting one: a student can publish reviews under their full name, their initials
(`A.N.`), or as Anonymous, with their own name rendered under each option and a live preview of
the finished review row. It is applied on the server — masking a name in the client would still
ship it in the payload. Creators can also hide their headline and close their inbox; a student
looking at that creator's course sees "not taking direct messages" rather than a button that
fails. Playback speed and autoplay carry across devices, and autoplay advances on a five-second
countdown you can stop.

## Design

A low-glare neutral base (`#F6F7F5` canvas, white surfaces), one calm primary — deep teal
`#0F766E` — and one warm accent, amber `#D4822A`, reserved for the things that genuinely deserve
attention: live indicators, upgrade paths, progress on a dark field. Call rooms deliberately
invert onto a dark "stage" surface, since a video grid on an off-white page is all glare.

Type is Bricolage Grotesque for headings and Inter for everything else.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | API and web together |
| `npm run dev:web` / `npm run dev:api` | One at a time |
| `npm run build` | Release build of both |
| `npm run typecheck` | TypeScript, no emit |
| `npm run db:up` / `db:down` / `db:reset` | The Docker database stack |
| `npm run db:migrate` | Apply EF Core migrations |
| `npm run db:migration -- <Name>` | Create a migration |

## Configuration

API settings live in `apps/api/src/CourseBridge.Api/appsettings.json`:

- `ConnectionStrings:Postgres`
- `Jwt:Signingkey` — **must** be set to 32+ characters outside Development, where the app
  refuses to start without it.
- `Smtp` — set `Enabled: true` to send real email; otherwise OTPs are written to the log.
- `Cors:Origins` — enforced in production. In Development any loopback origin is allowed, so the
  dev server can move off port 5173.

The web app reads `VITE_API_URL` (see `apps/web/.env.example`).

## Known gaps

Things deliberately left as seams rather than finished systems:

- **Payments.** Enrolling in a paid course and changing plan both succeed without a payment step.
  Both are single, obvious places to hand off to a provider and flip state from its webhook.
- **TURN.** WebRTC is configured with public STUN only. Peers behind symmetric NAT need a TURN
  server; add it to `RTC_CONFIG` in `apps/web/src/lib/webrtc.ts`.
- **Mesh scaling.** The group classroom is a full mesh, which is right for a seminar and wrong
  for a lecture hall. Past roughly 6–8 participants it needs an SFU.
- **Live-class presence** is an in-process dictionary, so it is single-instance. Scaling out needs
  a Redis backplane.
- **Adaptive bitrate streaming (HLS/DASH).** Video is progressive MP4 with range requests,
  which streams but offers one quality. Real adaptive streaming needs a transcoding pipeline
  — ffmpeg, somewhere async to run it, and storage per variant — and ffmpeg is not installed
  on this machine.
- **Chat presence** (used to decide whether a message needs an email) is an in-process
  dictionary, like live-class presence. Scaling out needs the same Redis backplane.
