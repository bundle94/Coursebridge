using CourseBridge.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CourseBridge.Infrastructure.Persistence.Configurations;

public class CourseConfiguration : IEntityTypeConfiguration<Course>
{
    public void Configure(EntityTypeBuilder<Course> e)
    {
        e.ToTable("courses");
        e.HasKey(x => x.Id);
        e.Property(x => x.Title).HasMaxLength(200).IsRequired();
        e.Property(x => x.Slug).HasMaxLength(220).IsRequired();
        e.HasIndex(x => x.Slug).IsUnique();
        e.Property(x => x.Summary).HasMaxLength(300);
        e.Property(x => x.DescriptionText).IsRequired();
        e.Property(x => x.Category).HasMaxLength(80);
        e.Property(x => x.Currency).HasMaxLength(3);
        e.Property(x => x.Price).HasPrecision(10, 2);
        e.HasOne(x => x.Creator).WithMany(u => u.AuthoredCourses)
            .HasForeignKey(x => x.CreatorId).OnDelete(DeleteBehavior.Restrict);
        e.HasOne(x => x.ReviewedBy).WithMany()
            .HasForeignKey(x => x.ReviewedById).OnDelete(DeleteBehavior.SetNull);
        // The moderation queue scans on this.
        e.HasIndex(x => new { x.ReviewStatus, x.SubmittedForReviewAt });
    }
}

public class CoursePrerequisiteConfiguration : IEntityTypeConfiguration<CoursePrerequisite>
{
    public void Configure(EntityTypeBuilder<CoursePrerequisite> e)
    {
        e.ToTable("course_prerequisites");
        e.HasKey(x => x.Id);
        e.Property(x => x.Text).HasMaxLength(300).IsRequired();
        e.HasOne(x => x.Course).WithMany(c => c.Prerequisites)
            .HasForeignKey(x => x.CourseId).OnDelete(DeleteBehavior.Cascade);
        // SetNull, not Restrict: a prerequisite pointing at a course must never be the
        // reason that course cannot be deleted. The entry keeps its text and loses its link.
        e.HasOne(x => x.LinkedCourse).WithMany()
            .HasForeignKey(x => x.LinkedCourseId).OnDelete(DeleteBehavior.SetNull);
        e.HasIndex(x => new { x.CourseId, x.Position });
    }
}

public class CourseSectionConfiguration : IEntityTypeConfiguration<CourseSection>
{
    public void Configure(EntityTypeBuilder<CourseSection> e)
    {
        e.ToTable("course_sections");
        e.HasKey(x => x.Id);
        e.Property(x => x.Title).HasMaxLength(200).IsRequired();
        e.HasOne(x => x.Course).WithMany(c => c.Sections)
            .HasForeignKey(x => x.CourseId).OnDelete(DeleteBehavior.Cascade);
        e.HasIndex(x => new { x.CourseId, x.Position });
    }
}

public class LessonConfiguration : IEntityTypeConfiguration<Lesson>
{
    public void Configure(EntityTypeBuilder<Lesson> e)
    {
        e.ToTable("lessons");
        e.HasKey(x => x.Id);
        e.Property(x => x.Title).HasMaxLength(200).IsRequired();
        e.Property(x => x.Description).HasMaxLength(4000);
        e.Property(x => x.TranscriptionError).HasMaxLength(500);
        // The worker scans on this.
        e.HasIndex(x => x.TranscriptionStatus);
        e.HasOne(x => x.Course).WithMany(c => c.Lessons)
            .HasForeignKey(x => x.CourseId).OnDelete(DeleteBehavior.Cascade);
        // SetNull, not Cascade: deleting a section is a change of heading, not a decision
        // to throw away the lessons under it. They fall back to ungrouped.
        e.HasOne(x => x.Section).WithMany(s => s.Lessons)
            .HasForeignKey(x => x.SectionId).OnDelete(DeleteBehavior.SetNull);
        e.HasIndex(x => new { x.CourseId, x.Position });
    }
}

public class LessonResourceConfiguration : IEntityTypeConfiguration<LessonResource>
{
    public void Configure(EntityTypeBuilder<LessonResource> e)
    {
        e.ToTable("lesson_resources");
        e.HasKey(x => x.Id);
        e.Property(x => x.Title).HasMaxLength(200).IsRequired();
        e.Property(x => x.Url).HasMaxLength(1000).IsRequired();
        e.HasOne(x => x.Lesson).WithMany(l => l.Resources)
            .HasForeignKey(x => x.LessonId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class LessonNoteConfiguration : IEntityTypeConfiguration<LessonNote>
{
    public void Configure(EntityTypeBuilder<LessonNote> e)
    {
        e.ToTable("lesson_notes");
        e.HasKey(x => x.Id);
        e.Property(x => x.Body).HasMaxLength(2000).IsRequired();
        e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        e.HasOne(x => x.Lesson).WithMany().HasForeignKey(x => x.LessonId).OnDelete(DeleteBehavior.Cascade);
        // The panel always reads one lesson's notes in playback order.
        e.HasIndex(x => new { x.UserId, x.LessonId, x.Seconds });
    }
}

public class DiscountCodeConfiguration : IEntityTypeConfiguration<DiscountCode>
{
    public void Configure(EntityTypeBuilder<DiscountCode> e)
    {
        e.ToTable("discount_codes");
        e.HasKey(x => x.Id);
        e.Property(x => x.Code).HasMaxLength(40).IsRequired();
        e.Property(x => x.Label).HasMaxLength(120).IsRequired();
        e.Property(x => x.Value).HasPrecision(10, 2);
        // Lookup is by code alone, and two codes with the same text would be ambiguous.
        e.HasIndex(x => x.Code).IsUnique();
        e.HasOne(x => x.Course).WithMany()
            .HasForeignKey(x => x.CourseId).OnDelete(DeleteBehavior.Cascade);
    }
}

public class EnrollmentConfiguration : IEntityTypeConfiguration<Enrollment>
{
    public void Configure(EntityTypeBuilder<Enrollment> e)
    {
        e.ToTable("enrollments");
        e.HasKey(x => x.Id);
        e.Property(x => x.AmountPaid).HasPrecision(10, 2);
        e.Property(x => x.PlatformFee).HasPrecision(10, 2);
        e.Property(x => x.CreatorEarnings).HasPrecision(10, 2);
        e.HasOne(x => x.Student).WithMany(u => u.Enrollments)
            .HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Cascade);
        e.HasOne(x => x.Course).WithMany(c => c.Enrollments)
            .HasForeignKey(x => x.CourseId).OnDelete(DeleteBehavior.Cascade);
        e.Property(x => x.DiscountAmount).HasPrecision(10, 2);
        e.Property(x => x.DiscountCodeUsed).HasMaxLength(40);
        e.Property(x => x.PaymentReference).HasMaxLength(255);
        // SetNull: retiring a code must never delete the enrolments that used it. The
        // code text and the amount are snapshotted on the row anyway.
        e.HasOne(x => x.DiscountCode).WithMany()
            .HasForeignKey(x => x.DiscountCodeId).OnDelete(DeleteBehavior.SetNull);
        e.HasIndex(x => new { x.StudentId, x.CourseId }).IsUnique();
    }
}

public class LessonProgressConfiguration : IEntityTypeConfiguration<LessonProgress>
{
    public void Configure(EntityTypeBuilder<LessonProgress> e)
    {
        e.ToTable("lesson_progress");
        e.HasKey(x => x.Id);
        e.HasOne(x => x.Enrollment).WithMany(x => x.Progress)
            .HasForeignKey(x => x.EnrollmentId).OnDelete(DeleteBehavior.Cascade);
        e.HasOne(x => x.Lesson).WithMany()
            .HasForeignKey(x => x.LessonId).OnDelete(DeleteBehavior.Cascade);
        e.HasIndex(x => new { x.EnrollmentId, x.LessonId }).IsUnique();
    }
}

public class CourseReviewConfiguration : IEntityTypeConfiguration<CourseReview>
{
    public void Configure(EntityTypeBuilder<CourseReview> e)
    {
        e.ToTable("course_reviews");
        e.HasKey(x => x.Id);
        e.Property(x => x.Body).HasMaxLength(2000);
        e.Property(x => x.ReplyBody).HasMaxLength(2000);
        e.HasOne(x => x.ReplyAuthor).WithMany()
            .HasForeignKey(x => x.ReplyAuthorId).OnDelete(DeleteBehavior.SetNull);
        e.HasOne(x => x.Course).WithMany(c => c.Reviews)
            .HasForeignKey(x => x.CourseId).OnDelete(DeleteBehavior.Cascade);
        e.HasOne(x => x.Student).WithMany()
            .HasForeignKey(x => x.StudentId).OnDelete(DeleteBehavior.Cascade);
        // One review per student per course - the upsert relies on this.
        e.HasIndex(x => new { x.CourseId, x.StudentId }).IsUnique();
        e.ToTable(t => t.HasCheckConstraint("ck_course_reviews_rating", "\"Rating\" BETWEEN 1 AND 5"));
    }
}

public class CourseReviewNoteConfiguration : IEntityTypeConfiguration<CourseReviewNote>
{
    public void Configure(EntityTypeBuilder<CourseReviewNote> e)
    {
        e.ToTable("course_review_notes");
        e.HasKey(x => x.Id);
        e.Property(x => x.Body).HasMaxLength(2000).IsRequired();
        e.Property(x => x.AuthorName).HasMaxLength(200).IsRequired();

        e.HasOne(x => x.Course).WithMany(c => c.ReviewNotes)
            .HasForeignKey(x => x.CourseId).OnDelete(DeleteBehavior.Cascade);
        e.HasOne(x => x.Lesson).WithMany()
            .HasForeignKey(x => x.LessonId).OnDelete(DeleteBehavior.Cascade);
        e.HasOne(x => x.Author).WithMany()
            .HasForeignKey(x => x.AuthorId).OnDelete(DeleteBehavior.SetNull);

        e.HasIndex(x => new { x.CourseId, x.CreatedAt });
    }
}
