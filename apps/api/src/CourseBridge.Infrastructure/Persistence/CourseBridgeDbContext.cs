using CourseBridge.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace CourseBridge.Infrastructure.Persistence;

public class CourseBridgeDbContext(DbContextOptions<CourseBridgeDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<RolePermission> RolePermissions => Set<RolePermission>();
    public DbSet<Subscription> Subscriptions => Set<Subscription>();
    public DbSet<PlanPrice> PlanPrices => Set<PlanPrice>();
    public DbSet<PlatformSetting> PlatformSettings => Set<PlatformSetting>();
    public DbSet<CourseCategory> CourseCategories => Set<CourseCategory>();
    public DbSet<ConfigurationChange> ConfigurationChanges => Set<ConfigurationChange>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<RegistrationSession> RegistrationSessions => Set<RegistrationSession>();
    public DbSet<UserPreferences> UserPreferences => Set<UserPreferences>();
    public DbSet<EmailChangeRequest> EmailChangeRequests => Set<EmailChangeRequest>();
    public DbSet<PasswordResetRequest> PasswordResetRequests => Set<PasswordResetRequest>();
    public DbSet<UserProfileDetails> UserProfileDetails => Set<UserProfileDetails>();
    public DbSet<UserInterest> UserInterests => Set<UserInterest>();
    public DbSet<Report> Reports => Set<Report>();
    public DbSet<DailyWatch> DailyWatch => Set<DailyWatch>();
    public DbSet<UserBlock> UserBlocks => Set<UserBlock>();
    public DbSet<ChatRead> ChatReads => Set<ChatRead>();
    public DbSet<Advert> Adverts => Set<Advert>();
    public DbSet<Course> Courses => Set<Course>();
    public DbSet<Lesson> Lessons => Set<Lesson>();
    public DbSet<LessonResource> LessonResources => Set<LessonResource>();
    public DbSet<Enrollment> Enrollments => Set<Enrollment>();
    public DbSet<LessonProgress> LessonProgress => Set<LessonProgress>();
    public DbSet<CourseReview> CourseReviews => Set<CourseReview>();
    public DbSet<CourseReviewNote> CourseReviewNotes => Set<CourseReviewNote>();
    public DbSet<ChatThread> ChatThreads => Set<ChatThread>();
    public DbSet<ChatMessage> ChatMessages => Set<ChatMessage>();
    public DbSet<LiveClass> LiveClasses => Set<LiveClass>();
    public DbSet<LiveClassParticipant> LiveClassParticipants => Set<LiveClassParticipant>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        base.OnModelCreating(b);
        b.ApplyConfigurationsFromAssembly(typeof(CourseBridgeDbContext).Assembly);
        RbacSeed.Apply(b);
    }
}
