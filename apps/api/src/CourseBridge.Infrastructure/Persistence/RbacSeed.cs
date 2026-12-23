using CourseBridge.Domain.Entities;
using CourseBridge.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace CourseBridge.Infrastructure.Persistence;

/// <summary>
/// The single source of truth for "who can do what". Each row says: this role has this
/// permission, provided the user holds at least this subscription tier. Free-tier rows
/// are unconditional, since every account starts on Free.
/// </summary>
public static class RbacSeed
{
    public static readonly (UserRole Role, Permission Permission, SubscriptionTier MinimumTier)[] Matrix =
    [
        // ---- Student ----
        (UserRole.Student, Permission.ViewCourseCatalog,        SubscriptionTier.Free),
        (UserRole.Student, Permission.EnrollInFreeCourse,       SubscriptionTier.Free),
        (UserRole.Student, Permission.EnrollInPaidCourse,       SubscriptionTier.Free),
        (UserRole.Student, Permission.TrackOwnProgress,         SubscriptionTier.Free),
        (UserRole.Student, Permission.ReviewEnrolledCourse,     SubscriptionTier.Free),
        (UserRole.Student, Permission.ChatWithEnrolledCreator,  SubscriptionTier.Pro),
        (UserRole.Student, Permission.JoinLiveClass,            SubscriptionTier.Pro),
        (UserRole.Student, Permission.VideoCallEnrolledCreator, SubscriptionTier.Ultimate),
        (UserRole.Student, Permission.SendVoiceNote,            SubscriptionTier.Ultimate),

        // ---- Creator ----
        (UserRole.Creator, Permission.ViewCourseCatalog,         SubscriptionTier.Free),
        (UserRole.Creator, Permission.CreateCourse,              SubscriptionTier.Free),
        (UserRole.Creator, Permission.ManageOwnCourses,          SubscriptionTier.Free),
        (UserRole.Creator, Permission.ViewOwnAnalytics,          SubscriptionTier.Free),
        // Creators learn too: they may review other people's courses they enrol in.
        // Reviewing their own is blocked in the controller, not by the permission.
        (UserRole.Creator, Permission.ReviewEnrolledCourse,      SubscriptionTier.Free),
        (UserRole.Creator, Permission.RespondToReviews,          SubscriptionTier.Free),
        (UserRole.Creator, Permission.EnrollInFreeCourse,        SubscriptionTier.Free),
        (UserRole.Creator, Permission.EnrollInPaidCourse,        SubscriptionTier.Free),
        (UserRole.Creator, Permission.TrackOwnProgress,          SubscriptionTier.Free),
        (UserRole.Creator, Permission.HostLiveClass,             SubscriptionTier.Pro),
        (UserRole.Creator, Permission.ChatWithEnrolledStudents,  SubscriptionTier.Pro),
        (UserRole.Creator, Permission.VideoCallStudents,         SubscriptionTier.Ultimate),
        (UserRole.Creator, Permission.SendVoiceNote,             SubscriptionTier.Ultimate),

        // ---- Admin: everything, no tier gate ----
        (UserRole.Admin, Permission.ViewCourseCatalog,      SubscriptionTier.Free),
        (UserRole.Admin, Permission.ReviewEnrolledCourse,  SubscriptionTier.Free),
        (UserRole.Admin, Permission.RespondToReviews,      SubscriptionTier.Free),
        (UserRole.Admin, Permission.ManageUsers,            SubscriptionTier.Free),
        (UserRole.Admin, Permission.ManageAllCourses,       SubscriptionTier.Free),
        (UserRole.Admin, Permission.ModerateCourses,       SubscriptionTier.Free),
        (UserRole.Admin, Permission.ManageSubscriptions,    SubscriptionTier.Free),
        (UserRole.Admin, Permission.ViewPlatformAnalytics,  SubscriptionTier.Free),
        (UserRole.Admin, Permission.CreateCourse,           SubscriptionTier.Free),
        (UserRole.Admin, Permission.ManageOwnCourses,       SubscriptionTier.Free),
        (UserRole.Admin, Permission.HostLiveClass,          SubscriptionTier.Free),
        (UserRole.Admin, Permission.ChatWithEnrolledStudents, SubscriptionTier.Free),
        (UserRole.Admin, Permission.VideoCallStudents,      SubscriptionTier.Free),
    ];

    public static void Apply(ModelBuilder b)
    {
        // The key is derived from (role, permission) rather than array position, so adding a
        // permission inserts one row instead of renumbering every row after it.
        var rows = Matrix.Select(m => new RolePermission
        {
            Id = SeedId(m.Role, m.Permission),
            Role = m.Role,
            Permission = m.Permission,
            MinimumTier = m.MinimumTier
        }).ToArray();

        b.Entity<RolePermission>().HasData(rows);
    }

    /// <summary>Stable surrogate key for a seeded (role, permission) pair.</summary>
    private static int SeedId(UserRole role, Permission permission) => (int)role * 1000 + (int)permission;

    /// <summary>Resolves the effective permission set for a role at a given tier.</summary>
    public static IReadOnlySet<Permission> Resolve(UserRole role, SubscriptionTier tier) =>
        Matrix.Where(m => m.Role == role && m.MinimumTier <= tier)
              .Select(m => m.Permission)
              .ToHashSet();
}
