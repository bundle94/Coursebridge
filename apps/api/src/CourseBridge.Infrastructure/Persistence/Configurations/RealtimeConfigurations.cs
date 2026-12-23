using CourseBridge.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CourseBridge.Infrastructure.Persistence.Configurations;

public class ChatThreadConfiguration : IEntityTypeConfiguration<ChatThread>
{
    public void Configure(EntityTypeBuilder<ChatThread> e)
    {
        e.ToTable("chat_threads");
        e.HasKey(x => x.Id);
        e.HasOne(x => x.ParticipantA).WithMany()
            .HasForeignKey(x => x.ParticipantAId).OnDelete(DeleteBehavior.Restrict);
        e.HasOne(x => x.ParticipantB).WithMany()
            .HasForeignKey(x => x.ParticipantBId).OnDelete(DeleteBehavior.Restrict);
        e.HasOne(x => x.Course).WithMany()
            .HasForeignKey(x => x.CourseId).OnDelete(DeleteBehavior.Cascade);

        // Two partial indexes rather than one: in Postgres NULLs do not collide, so a single
        // index over a nullable CourseId would let duplicate direct threads through.
        e.HasIndex(x => new { x.ParticipantAId, x.ParticipantBId, x.CourseId })
            .IsUnique()
            .HasFilter("\"CourseId\" IS NOT NULL AND \"ParticipantAId\" IS NOT NULL");
        e.HasIndex(x => new { x.ParticipantAId, x.ParticipantBId })
            .IsUnique()
            .HasFilter("\"CourseId\" IS NULL AND \"ParticipantAId\" IS NOT NULL");

        // A course has exactly one group channel. The participant columns are null there,
        // so the pair indexes above cannot enforce it.
        e.HasIndex(x => x.CourseId)
            .IsUnique()
            .HasDatabaseName("ix_chat_threads_course_group")
            .HasFilter("\"Kind\" = 2");
    }
}

public class ChatMessageConfiguration : IEntityTypeConfiguration<ChatMessage>
{
    public void Configure(EntityTypeBuilder<ChatMessage> e)
    {
        e.ToTable("chat_messages");
        e.HasKey(x => x.Id);
        e.Property(x => x.Body).HasMaxLength(4000);
        e.Property(x => x.MediaUrl).HasMaxLength(1000);
        e.HasOne(x => x.Thread).WithMany(t => t.Messages)
            .HasForeignKey(x => x.ThreadId).OnDelete(DeleteBehavior.Cascade);
        e.Property(x => x.MediaName).HasMaxLength(260);
        e.HasOne(x => x.Sender).WithMany()
            .HasForeignKey(x => x.SenderId).OnDelete(DeleteBehavior.Restrict);

        // A reply keeps pointing at its target; removing the target nulls the link rather
        // than taking the reply with it.
        e.HasOne(x => x.ReplyTo).WithMany()
            .HasForeignKey(x => x.ReplyToId).OnDelete(DeleteBehavior.SetNull);

        e.HasIndex(x => new { x.ThreadId, x.SentAt });
    }
}

public class ChatReadConfiguration : IEntityTypeConfiguration<ChatRead>
{
    public void Configure(EntityTypeBuilder<ChatRead> e)
    {
        e.ToTable("chat_reads");
        e.HasKey(x => new { x.ThreadId, x.UserId });

        e.HasOne(x => x.Thread).WithMany()
            .HasForeignKey(x => x.ThreadId).OnDelete(DeleteBehavior.Cascade);
        e.HasOne(x => x.User).WithMany()
            .HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);

        // "Everything I have read, across threads" drives the sidebar badge.
        e.HasIndex(x => x.UserId);
    }
}

public class UserBlockConfiguration : IEntityTypeConfiguration<UserBlock>
{
    public void Configure(EntityTypeBuilder<UserBlock> e)
    {
        e.ToTable("user_blocks");
        e.HasKey(x => new { x.BlockerId, x.BlockedId });

        e.HasOne(x => x.Blocker).WithMany()
            .HasForeignKey(x => x.BlockerId).OnDelete(DeleteBehavior.Cascade);
        // Restrict, not Cascade: two cascade paths into users is more than SQL Server-style
        // providers accept, and a removed account takes its own blocks with it anyway.
        e.HasOne(x => x.Blocked).WithMany()
            .HasForeignKey(x => x.BlockedId).OnDelete(DeleteBehavior.Restrict);

        // "Is this person blocked by anyone I care about" is always asked this way round.
        e.HasIndex(x => x.BlockedId);
    }
}

public class LiveClassConfiguration : IEntityTypeConfiguration<LiveClass>
{
    public void Configure(EntityTypeBuilder<LiveClass> e)
    {
        e.ToTable("live_classes");
        e.HasKey(x => x.Id);
        e.Property(x => x.Title).HasMaxLength(200).IsRequired();
        e.Property(x => x.Description).HasMaxLength(2000);
        e.HasOne(x => x.Course).WithMany()
            .HasForeignKey(x => x.CourseId).OnDelete(DeleteBehavior.Cascade);
        e.HasOne(x => x.Host).WithMany()
            .HasForeignKey(x => x.HostId).OnDelete(DeleteBehavior.Restrict);
        e.Ignore(x => x.EndsAt);
        // Sweeping overdue classes scans on these two.
        e.HasIndex(x => new { x.Status, x.ScheduledFor });
    }
}

public class LiveClassParticipantConfiguration : IEntityTypeConfiguration<LiveClassParticipant>
{
    public void Configure(EntityTypeBuilder<LiveClassParticipant> e)
    {
        e.ToTable("live_class_participants");
        e.HasKey(x => x.Id);
        e.HasOne(x => x.LiveClass).WithMany(c => c.Participants)
            .HasForeignKey(x => x.LiveClassId).OnDelete(DeleteBehavior.Cascade);
        e.HasOne(x => x.User).WithMany()
            .HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        e.HasIndex(x => new { x.LiveClassId, x.UserId }).IsUnique();
    }
}
