using CourseBridge.Domain.Entities;
using CourseBridge.Domain.Enums;
using CourseBridge.Infrastructure.Persistence;
using CourseBridge.Infrastructure.Security;
using Microsoft.EntityFrameworkCore;

namespace CourseBridge.Api.Services;

/// <summary>
/// Puts a usable platform in front of a fresh database: one account per role and tier,
/// plus published courses with lessons so the player and progress tracking have something
/// to work on. Runs once - it no-ops as soon as any user exists.
/// </summary>
public static class DemoSeeder
{
    public const string DemoPassword = "Password123!";

    public static async Task SeedAsync(CourseBridgeDbContext db, IPasswordHasher hasher, ILogger logger)
    {
        if (await db.Users.AnyAsync()) return;

        logger.LogInformation("Seeding demo data");

        User Make(string email, string first, string last, UserRole role, string? headline = null) => new()
        {
            Email = email,
            PasswordHash = hasher.Hash(DemoPassword),
            FirstName = first,
            LastName = last,
            PhoneNumber = "+353 1 555 0100",
            Role = role,
            Headline = headline,
            EmailVerified = true,
            AvatarUrl = $"https://api.dicebear.com/7.x/initials/svg?seed={first}+{last}&backgroundColor=0F766E"
        };

        var admin = Make("admin@coursebridge.app", "Ada", "Nwosu", UserRole.Admin);
        var creatorPro = Make("creator@coursebridge.app", "Lena", "Okafor", UserRole.Creator,
            "Design systems lead, 11 years in product");
        var creatorUltimate = Make("creator.ultimate@coursebridge.app", "Marcus", "Hale", UserRole.Creator,
            "Staff engineer, distributed systems");
        var studentFree = Make("student@coursebridge.app", "Tomas", "Byrne", UserRole.Student);
        var studentPro = Make("student.pro@coursebridge.app", "Aoife", "Kelly", UserRole.Student);
        var studentUltimate = Make("student.ultimate@coursebridge.app", "Ravi", "Menon", UserRole.Student);

        var users = new[] { admin, creatorPro, creatorUltimate, studentFree, studentPro, studentUltimate };
        db.Users.AddRange(users);

        // Matches the seeded plan_prices rows.
        var seededPrice = new Dictionary<SubscriptionTier, decimal>
        {
            [SubscriptionTier.Free] = 0m,
            [SubscriptionTier.Pro] = 12m,
            [SubscriptionTier.Ultimate] = 29m,
        };

        Subscription Sub(User u, SubscriptionTier tier) => new()
        {
            UserId = u.Id,
            Tier = tier,
            Status = SubscriptionStatus.Active,
            MonthlyPrice = seededPrice[tier],
            ExpiresAt = tier == SubscriptionTier.Free ? null : DateTimeOffset.UtcNow.AddMonths(12)
        };

        db.Subscriptions.AddRange(
            Sub(admin, SubscriptionTier.Ultimate),
            Sub(creatorPro, SubscriptionTier.Pro),
            Sub(creatorUltimate, SubscriptionTier.Ultimate),
            Sub(studentFree, SubscriptionTier.Free),
            Sub(studentPro, SubscriptionTier.Pro),
            Sub(studentUltimate, SubscriptionTier.Ultimate));

        var courses = new[]
        {
            BuildCourse(creatorPro, "Design Systems from Scratch", "Design",
                "Build a component library that survives three redesigns and four product managers.",
                free: false, price: 79m,
                prerequisites: ["Comfortable with Figma", "Some HTML and CSS"],
                lessons:
                [
                    ("What a design system actually is", "Tokens, components, and the governance that holds them together.", 740),
                    ("Colour and type scales", "Picking ramps that stay legible at every size and in both themes.", 1120),
                    ("Component API design", "Props that age well, and the ones that trap you.", 1340),
                    ("Documentation that gets read", "Writing usage guidance engineers actually follow.", 905),
                    ("Shipping and versioning", "Release trains, deprecations, and migration notes.", 1010)
                ]),

            BuildCourse(creatorUltimate, "Distributed Systems for Working Engineers", "Engineering",
                "Consensus, partitions and the failure modes you will meet in production.",
                free: false, price: 129m,
                prerequisites: ["Solid in one backend language", "Basic networking"],
                lessons:
                [
                    ("Failure is the default state", "Why the network will always let you down.", 820),
                    ("Replication and consistency", "Linearisability, causal consistency, and what you can afford.", 1430),
                    ("Consensus without the maths", "Raft, explained through a leader election you can picture.", 1610),
                    ("Idempotency and retries", "Making at-least-once delivery safe to live with.", 1180),
                    ("Observability under load", "Traces and metrics that still work when everything is on fire.", 1265)
                ]),

            BuildCourse(creatorPro, "Practical Accessibility", "Design",
                "Ship interfaces that work for keyboard, screen reader and low vision users.",
                free: true, price: 0m,
                prerequisites: [],
                lessons:
                [
                    ("The four principles, briefly", "Perceivable, operable, understandable, robust.", 610),
                    ("Keyboard first", "Focus order, visible focus, and skip links.", 880),
                    ("Semantics over ARIA", "Use the element that already does the job.", 950),
                    ("Colour and contrast", "Meeting AA without a grey-on-grey interface.", 720)
                ]),

            BuildCourse(creatorUltimate, "TypeScript for React Teams", "Engineering",
                "Types that catch real bugs instead of fighting you in review.",
                free: true, price: 0m,
                prerequisites: ["Working knowledge of React"],
                lessons:
                [
                    ("Structural typing in practice", "Why your interface matched something you did not expect.", 700),
                    ("Generics without tears", "Constraints, inference, and when to stop.", 1090),
                    ("Typing component props well", "Discriminated unions for components with modes.", 980),
                    ("Narrowing and guards", "Making unknown data safe at the boundary.", 860)
                ])
        };

        db.Courses.AddRange(courses);

        // Give the Pro and Ultimate students some history so progress bars are not all zero.
        var designSystems = courses[0];
        var accessibility = courses[2];

        var e1 = new Enrollment { StudentId = studentPro.Id, CourseId = designSystems.Id, AmountPaid = designSystems.Price };
        var e2 = new Enrollment { StudentId = studentPro.Id, CourseId = accessibility.Id };
        var e3 = new Enrollment { StudentId = studentUltimate.Id, CourseId = designSystems.Id, AmountPaid = designSystems.Price };
        var e4 = new Enrollment { StudentId = studentFree.Id, CourseId = accessibility.Id };
        db.Enrollments.AddRange(e1, e2, e3, e4);

        var dsLessons = designSystems.Lessons.OrderBy(l => l.Position).ToList();
        db.LessonProgress.AddRange(
            new LessonProgress { EnrollmentId = e1.Id, LessonId = dsLessons[0].Id, SecondsWatched = dsLessons[0].DurationSeconds, Completed = true, CompletedAt = DateTimeOffset.UtcNow.AddDays(-6) },
            new LessonProgress { EnrollmentId = e1.Id, LessonId = dsLessons[1].Id, SecondsWatched = dsLessons[1].DurationSeconds, Completed = true, CompletedAt = DateTimeOffset.UtcNow.AddDays(-4) },
            new LessonProgress { EnrollmentId = e1.Id, LessonId = dsLessons[2].Id, SecondsWatched = 420 },
            new LessonProgress { EnrollmentId = e3.Id, LessonId = dsLessons[0].Id, SecondsWatched = dsLessons[0].DurationSeconds, Completed = true, CompletedAt = DateTimeOffset.UtcNow.AddDays(-2) });

        // A few reviews so the ratings breakdown has something to show.
        db.CourseReviews.AddRange(
            new CourseReview
            {
                CourseId = designSystems.Id, StudentId = studentPro.Id, Rating = 5,
                Body = "The component API chapter alone paid for this. I had been arguing with my team "
                     + "about prop explosion for months and lesson 3 gave me the vocabulary for it.",
                CreatedAt = DateTimeOffset.UtcNow.AddDays(-5)
            },
            new CourseReview
            {
                CourseId = designSystems.Id, StudentId = studentUltimate.Id, Rating = 4,
                Body = "Clear and well paced. I would have liked more on theming across brands, "
                     + "but what is here is solid.",
                CreatedAt = DateTimeOffset.UtcNow.AddDays(-2),
                // A creator response, so the reply thread is visible out of the box.
                ReplyBody = "Thanks Ravi - multi-brand theming is the next module I am recording.",
                ReplyAuthorId = creatorPro.Id,
                RepliedAt = DateTimeOffset.UtcNow.AddDays(-1)
            },
            new CourseReview
            {
                CourseId = accessibility.Id, StudentId = studentFree.Id, Rating = 5,
                Body = "Short, practical, and it changed how I build forms. The keyboard lesson is the "
                     + "one I keep sending to people.",
                CreatedAt = DateTimeOffset.UtcNow.AddDays(-9)
            },
            new CourseReview
            {
                CourseId = accessibility.Id, StudentId = studentPro.Id, Rating = 4,
                CreatedAt = DateTimeOffset.UtcNow.AddDays(-1)
            });

        // A chat thread the Pro student can open straight away.
        var (threadA, threadB) = ChatThread.Normalise(studentPro.Id, creatorPro.Id);
        var thread = new ChatThread
        {
            ParticipantAId = threadA,
            ParticipantBId = threadB,
            CourseId = designSystems.Id,
            LastMessageAt = DateTimeOffset.UtcNow.AddHours(-3)
        };
        db.ChatThreads.Add(thread);
        db.ChatMessages.AddRange(
            new ChatMessage { ThreadId = thread.Id, SenderId = studentPro.Id, Body = "The token naming in lesson 2 - do you version those separately? 🤔", SentAt = DateTimeOffset.UtcNow.AddHours(-4) },
            new ChatMessage { ThreadId = thread.Id, SenderId = creatorPro.Id, Body = "Good question. Same package, but semver on the whole set. I cover it in lesson 5. 👍", SentAt = DateTimeOffset.UtcNow.AddHours(-3) });

        db.LiveClasses.Add(new LiveClass
        {
            CourseId = designSystems.Id,
            HostId = creatorPro.Id,
            Title = "Office hours: critique your component API",
            Description = "Bring a component you are unsure about. We will pull it apart together.",
            ScheduledFor = DateTimeOffset.UtcNow.AddDays(1).AddHours(2),
            DurationMinutes = 60
        });

        await db.SaveChangesAsync();
        logger.LogInformation("Seeded {Users} users and {Courses} courses. Demo password: {Password}",
            users.Length, courses.Length, DemoPassword);
    }

    private static Course BuildCourse(
        User creator, string title, string category, string summary,
        bool free, decimal price, string[] prerequisites,
        (string Title, string Description, int Duration)[] lessons)
    {
        var course = new Course
        {
            CreatorId = creator.Id,
            Title = title,
            Slug = Mapping.Slugify(title),
            Summary = summary,
            Description = summary + "\n\n" + string.Join("\n", lessons.Select(l => $"- {l.Title}: {l.Description}")),
            DescriptionText = summary + "\n\n" + string.Join("\n", lessons.Select(l => $"- {l.Title}: {l.Description}")),
            Category = category,
            Prerequisites = prerequisites.Select((text, i) => new CoursePrerequisite { Text = text, Position = i + 1 }).ToList(),
            IsFree = free,
            Price = price,
            IsPublished = true,
            ReviewStatus = CourseReviewStatus.Approved,
            ReviewedAt = DateTimeOffset.UtcNow.AddDays(-14),
            ThumbnailUrl = null
        };

        course.Lessons = lessons.Select((l, i) => new Lesson
        {
            CourseId = course.Id,
            Title = l.Title,
            Description = l.Description,
            Position = i + 1,
            DurationSeconds = l.Duration,
            IsPreview = i == 0,
            // Public sample media, so the player and the PDF reader have something to load.
            //
            // Two things this URL has to satisfy, and the previous one stopped meeting both:
            // it must actually resolve (the old gtv-videos-bucket sample now returns 403,
            // which left every seeded lesson with a dead video), and it must send CORS
            // headers, because the player sets crossorigin so that caption tracks can load.
            // This one is CC0 and served from GitHub Pages with Access-Control-Allow-Origin: *.
            VideoUrl = "https://mdn.github.io/shared-assets/videos/flower.mp4",
            Resources = i == 1
                ?
                [
                    new LessonResource
                    {
                        Kind = LessonResourceKind.Pdf,
                        Title = $"{l.Title} - worksheet",
                        // Served by this API rather than fetched from w3.org. The reader
                        // reads the bytes with fetch, so a third-party host that sends no
                        // Access-Control-Allow-Origin is unreadable in-page however valid
                        // the file is.
                        Url = "/uploads/documents/sample-worksheet.pdf",
                        SizeBytes = 13_264
                    }
                ]
                : []
        }).ToList();

        return course;
    }
}
