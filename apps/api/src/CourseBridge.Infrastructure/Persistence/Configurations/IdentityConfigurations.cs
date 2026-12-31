using CourseBridge.Domain.Entities;
using CourseBridge.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CourseBridge.Infrastructure.Persistence.Configurations;

public class UserConfiguration : IEntityTypeConfiguration<User>
{
    public void Configure(EntityTypeBuilder<User> e)
    {
        e.ToTable("users");
        e.HasKey(x => x.Id);
        e.Property(x => x.Email).HasMaxLength(256).IsRequired();
        e.HasIndex(x => x.Email).IsUnique();
        e.Property(x => x.PasswordHash).HasMaxLength(256).IsRequired();
        e.Property(x => x.FirstName).HasMaxLength(100).IsRequired();
        e.Property(x => x.LastName).HasMaxLength(100).IsRequired();
        e.Property(x => x.PhoneNumber).HasMaxLength(32);
        e.Property(x => x.Headline).HasMaxLength(160);
        e.Property(x => x.Bio).HasMaxLength(2000);
        e.Ignore(x => x.FullName);
    }
}

public class RolePermissionConfiguration : IEntityTypeConfiguration<RolePermission>
{
    public void Configure(EntityTypeBuilder<RolePermission> e)
    {
        e.ToTable("role_permissions");
        e.HasKey(x => x.Id);
        e.HasIndex(x => new { x.Role, x.Permission }).IsUnique();
    }
}

public class SubscriptionConfiguration : IEntityTypeConfiguration<Subscription>
{
    public void Configure(EntityTypeBuilder<Subscription> e)
    {
        e.ToTable("subscriptions");
        e.HasKey(x => x.Id);
        e.HasOne(x => x.User).WithMany(u => u.Subscriptions)
            .HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        e.HasIndex(x => new { x.UserId, x.Status });
        e.Property(x => x.ExternalReference).HasMaxLength(128);
        e.Property(x => x.MonthlyPrice).HasPrecision(10, 2);
    }
}

public class RefreshTokenConfiguration : IEntityTypeConfiguration<RefreshToken>
{
    public void Configure(EntityTypeBuilder<RefreshToken> e)
    {
        e.ToTable("refresh_tokens");
        e.HasKey(x => x.Id);
        e.HasOne(x => x.User).WithMany(u => u.RefreshTokens)
            .HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        e.Property(x => x.TokenHash).HasMaxLength(128).IsRequired();
        e.HasIndex(x => x.TokenHash).IsUnique();
        e.Property(x => x.UserAgent).HasMaxLength(256);
        e.Ignore(x => x.IsActive);
    }
}

public class RegistrationSessionConfiguration : IEntityTypeConfiguration<RegistrationSession>
{
    public void Configure(EntityTypeBuilder<RegistrationSession> e)
    {
        e.ToTable("registration_sessions");
        e.HasKey(x => x.Id);
        e.Property(x => x.Email).HasMaxLength(256).IsRequired();
        e.Property(x => x.OtpHash).HasMaxLength(128).IsRequired();
        e.HasIndex(x => x.Email);
    }
}

public class PlanPriceConfiguration : IEntityTypeConfiguration<PlanPrice>
{
    public void Configure(EntityTypeBuilder<PlanPrice> e)
    {
        e.ToTable("plan_prices");
        e.HasKey(x => x.Tier);
        e.Property(x => x.Tier).ValueGeneratedNever();
        e.Property(x => x.MonthlyPrice).HasPrecision(10, 2);
        e.Property(x => x.Currency).HasMaxLength(3);
        e.HasOne(x => x.UpdatedBy).WithMany()
            .HasForeignKey(x => x.UpdatedById).OnDelete(DeleteBehavior.SetNull);

        // Seeded with the prices that were previously compiled in.
        e.HasData(
            new PlanPrice { Tier = SubscriptionTier.Free, MonthlyPrice = 0m, Currency = "EUR", UpdatedAt = DateTimeOffset.UnixEpoch },
            new PlanPrice { Tier = SubscriptionTier.Pro, MonthlyPrice = 12m, Currency = "EUR", UpdatedAt = DateTimeOffset.UnixEpoch },
            new PlanPrice { Tier = SubscriptionTier.Ultimate, MonthlyPrice = 29m, Currency = "EUR", UpdatedAt = DateTimeOffset.UnixEpoch });
    }
}

public class PlatformSettingConfiguration : IEntityTypeConfiguration<PlatformSetting>
{
    public void Configure(EntityTypeBuilder<PlatformSetting> e)
    {
        e.ToTable("platform_settings");
        e.HasKey(x => x.Key);
        e.Property(x => x.Key).HasMaxLength(100);
        e.Property(x => x.Value).HasMaxLength(500).IsRequired();
        e.HasOne(x => x.UpdatedBy).WithMany()
            .HasForeignKey(x => x.UpdatedById).OnDelete(DeleteBehavior.SetNull);
    }
}

public class CourseCategoryConfiguration : IEntityTypeConfiguration<CourseCategory>
{
    public void Configure(EntityTypeBuilder<CourseCategory> e)
    {
        e.ToTable("course_categories");
        e.HasKey(x => x.Id);
        e.Property(x => x.Name).HasMaxLength(80).IsRequired();
        e.Property(x => x.Slug).HasMaxLength(80).IsRequired();
        e.HasIndex(x => x.Slug).IsUnique();

        // The list that used to be hardcoded in the course editor.
        e.HasData(
            new CourseCategory { Id = 1, Name = "General", Slug = "general", Position = 1 },
            new CourseCategory { Id = 2, Name = "Design", Slug = "design", Position = 2 },
            new CourseCategory { Id = 3, Name = "Engineering", Slug = "engineering", Position = 3 },
            new CourseCategory { Id = 4, Name = "Business", Slug = "business", Position = 4 },
            new CourseCategory { Id = 5, Name = "Data", Slug = "data", Position = 5 },
            new CourseCategory { Id = 6, Name = "Languages", Slug = "languages", Position = 6 },
            new CourseCategory { Id = 7, Name = "Wellbeing", Slug = "wellbeing", Position = 7 });
    }
}

public class ConfigurationChangeConfiguration : IEntityTypeConfiguration<ConfigurationChange>
{
    public void Configure(EntityTypeBuilder<ConfigurationChange> e)
    {
        e.ToTable("configuration_changes");
        e.HasKey(x => x.Id);
        e.Property(x => x.Key).HasMaxLength(150).IsRequired();
        e.Property(x => x.Label).HasMaxLength(200).IsRequired();
        e.Property(x => x.OldValue).HasMaxLength(200);
        e.Property(x => x.NewValue).HasMaxLength(200).IsRequired();
        e.Property(x => x.ChangedByName).HasMaxLength(200).IsRequired();

        // Deleting the actor must not delete the record of what they did.
        e.HasOne(x => x.ChangedBy).WithMany()
            .HasForeignKey(x => x.ChangedById).OnDelete(DeleteBehavior.SetNull);

        e.HasIndex(x => x.ChangedAt);
        e.HasIndex(x => new { x.Area, x.ChangedAt });
    }
}

public class UserPreferencesConfiguration : IEntityTypeConfiguration<UserPreferences>
{
    public void Configure(EntityTypeBuilder<UserPreferences> e)
    {
        e.ToTable("user_preferences");
        e.HasKey(x => x.UserId);
        e.Property(x => x.TimeZoneId).HasMaxLength(64);
        e.Property(x => x.PlaybackSpeed).HasPrecision(3, 2);
        e.HasOne(x => x.User).WithOne()
            .HasForeignKey<UserPreferences>(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class EmailChangeRequestConfiguration : IEntityTypeConfiguration<EmailChangeRequest>
{
    public void Configure(EntityTypeBuilder<EmailChangeRequest> e)
    {
        e.ToTable("email_change_requests");
        e.HasKey(x => x.Id);
        e.Property(x => x.NewEmail).HasMaxLength(256).IsRequired();
        e.Property(x => x.OtpHash).HasMaxLength(128).IsRequired();
        e.HasOne(x => x.User).WithMany()
            .HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        e.HasIndex(x => x.UserId);
    }
}

public class PasswordResetRequestConfiguration : IEntityTypeConfiguration<PasswordResetRequest>
{
    public void Configure(EntityTypeBuilder<PasswordResetRequest> e)
    {
        e.ToTable("password_reset_requests");
        e.HasKey(x => x.Id);
        e.Property(x => x.OtpHash).HasMaxLength(128).IsRequired();
        e.Property(x => x.ResetTokenHash).HasMaxLength(128);
        e.HasOne(x => x.User).WithMany()
            .HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        e.HasIndex(x => x.UserId);
    }
}

public class UserProfileDetailsConfiguration : IEntityTypeConfiguration<UserProfileDetails>
{
    public void Configure(EntityTypeBuilder<UserProfileDetails> e)
    {
        e.ToTable("user_profile_details");
        e.HasKey(x => x.UserId);
        e.Property(x => x.CountryCode).HasMaxLength(2).IsFixedLength();
        e.Property(x => x.City).HasMaxLength(120);
        e.Property(x => x.PreferredLanguage).HasMaxLength(16);
        e.Property(x => x.GenderSelfDescribed).HasMaxLength(60);
        e.Property(x => x.JobRole).HasMaxLength(120);
        e.Property(x => x.Industry).HasMaxLength(80);
        e.Property(x => x.Organisation).HasMaxLength(160);

        e.HasOne(x => x.User).WithOne()
            .HasForeignKey<UserProfileDetails>(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        // Every analytics query groups by one of these.
        e.HasIndex(x => x.CountryCode);
        e.HasIndex(x => x.AgeBand);
        e.HasIndex(x => x.PrimaryGoal);
        e.HasIndex(x => x.HeardAboutUs);
    }
}

public class UserInterestConfiguration : IEntityTypeConfiguration<UserInterest>
{
    public void Configure(EntityTypeBuilder<UserInterest> e)
    {
        e.ToTable("user_interests");
        e.HasKey(x => new { x.UserId, x.CategoryId });

        e.HasOne(x => x.User).WithMany()
            .HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);

        // An interest in a deleted category points at nothing, so it goes with it. Blocking
        // the delete instead would let a handful of ticked boxes veto an admin, and the
        // deletion path already refuses while any *course* still uses the category.
        e.HasOne(x => x.Category).WithMany()
            .HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.Cascade);

        e.HasIndex(x => x.CategoryId);
    }
}

public class ReportConfiguration : IEntityTypeConfiguration<Report>
{
    public void Configure(EntityTypeBuilder<Report> e)
    {
        e.ToTable("reports");
        e.HasKey(x => x.Id);
        e.Property(x => x.TargetLabel).HasMaxLength(300).IsRequired();
        e.Property(x => x.Details).HasMaxLength(2000);
        e.Property(x => x.ResolvedByName).HasMaxLength(200);
        e.Property(x => x.ResolutionNote).HasMaxLength(2000);

        e.HasOne(x => x.Reporter).WithMany()
            .HasForeignKey(x => x.ReporterId).OnDelete(DeleteBehavior.Cascade);

        // The report outlives the account that resolved it.
        e.HasOne(x => x.ResolvedBy).WithMany()
            .HasForeignKey(x => x.ResolvedById).OnDelete(DeleteBehavior.SetNull);

        // The queue is read open-first, newest-first.
        e.HasIndex(x => new { x.Status, x.CreatedAt });

        // One person cannot pile ten reports onto the same thing.
        e.HasIndex(x => new { x.ReporterId, x.Target, x.TargetId }).IsUnique();
    }
}

public class CreatorPayoutConfiguration : IEntityTypeConfiguration<CreatorPayout>
{
    public void Configure(EntityTypeBuilder<CreatorPayout> e)
    {
        e.ToTable("creator_payouts");
        e.HasKey(x => x.Id);
        e.Property(x => x.Amount).HasPrecision(10, 2);
        e.Property(x => x.Currency).HasMaxLength(3).IsRequired();
        e.Property(x => x.Reference).HasMaxLength(200);
        e.Property(x => x.Note).HasMaxLength(2000);
        e.Property(x => x.RecordedByName).HasMaxLength(200);

        // Deleting a creator takes their payment history with them; there is no creator
        // left to owe, and the rows name nobody else.
        e.HasOne(x => x.Creator).WithMany()
            .HasForeignKey(x => x.CreatorId).OnDelete(DeleteBehavior.Cascade);

        // The payment outlives the administrator who authorised it.
        e.HasOne(x => x.RecordedBy).WithMany()
            .HasForeignKey(x => x.RecordedById).OnDelete(DeleteBehavior.SetNull);

        // Every read is "what has this creator been paid", newest first.
        e.HasIndex(x => new { x.CreatorId, x.CreatedAt });
    }
}

public class AdvertConfiguration : IEntityTypeConfiguration<Advert>
{
    public void Configure(EntityTypeBuilder<Advert> e)
    {
        e.ToTable("adverts");
        e.HasKey(x => x.Id);
        e.Property(x => x.Title).HasMaxLength(200).IsRequired();
        e.Property(x => x.Advertiser).HasMaxLength(120).IsRequired();
        e.Property(x => x.VideoUrl).HasMaxLength(1000).IsRequired();
        e.Property(x => x.ClickThroughUrl).HasMaxLength(2000);

        e.HasOne(x => x.CreatedBy).WithMany()
            .HasForeignKey(x => x.CreatedById).OnDelete(DeleteBehavior.SetNull);

        // Serving asks "what is running now", which is this index.
        e.HasIndex(x => new { x.IsActive, x.StartsAt, x.EndsAt });
    }
}

public class DailyWatchConfiguration : IEntityTypeConfiguration<DailyWatch>
{
    public void Configure(EntityTypeBuilder<DailyWatch> e)
    {
        e.ToTable("daily_watch");
        e.HasKey(x => new { x.UserId, x.Day, x.CourseId });

        e.HasOne(x => x.User).WithMany()
            .HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);

        e.HasOne(x => x.Course).WithMany()
            .HasForeignKey(x => x.CourseId).OnDelete(DeleteBehavior.Cascade);

        // Every read is "this person, this date range".
        e.HasIndex(x => new { x.UserId, x.Day });
    }
}

public class NotificationConfiguration : IEntityTypeConfiguration<Notification>
{
    public void Configure(EntityTypeBuilder<Notification> e)
    {
        e.ToTable("notifications");
        e.HasKey(x => x.Id);
        e.Property(x => x.Title).HasMaxLength(200).IsRequired();
        e.Property(x => x.Body).HasMaxLength(500).IsRequired();
        e.Property(x => x.ActorName).HasMaxLength(200);
        e.Property(x => x.ActorAvatarUrl).HasMaxLength(500);
        e.Property(x => x.CourseSlug).HasMaxLength(200);

        // Closing an account takes its notifications with it; they are only ever about them.
        e.HasOne(x => x.User).WithMany()
            .HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);

        // The bell asks exactly one question - "my newest, unread first" - and the unread
        // count asks half of it.
        e.HasIndex(x => new { x.UserId, x.CreatedAt });
        e.HasIndex(x => new { x.UserId, x.ReadAt });
    }
}
