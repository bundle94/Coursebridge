using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CourseBridge.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class GeneraliseChatThreadParticipants : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_chat_threads_users_CreatorId",
                table: "chat_threads");

            migrationBuilder.DropForeignKey(
                name: "FK_chat_threads_users_StudentId",
                table: "chat_threads");

            migrationBuilder.DropIndex(
                name: "IX_chat_threads_CreatorId",
                table: "chat_threads");

            migrationBuilder.DropIndex(
                name: "IX_chat_threads_StudentId_CreatorId_CourseId",
                table: "chat_threads");

            migrationBuilder.RenameColumn(
                name: "StudentId",
                table: "chat_threads",
                newName: "ParticipantBId");

            migrationBuilder.RenameColumn(
                name: "CreatorId",
                table: "chat_threads",
                newName: "ParticipantAId");

            // The renamed columns hold the pair in whatever order it was written as
            // (student, creator). The new model needs a deterministic order so one
            // conversation cannot exist twice under swapped participants - and so the
            // unique indexes below actually constrain anything. Swap the rows that are the
            // wrong way round, before those indexes are created.
            migrationBuilder.Sql(
                @"UPDATE chat_threads SET ""ParticipantAId"" = ""ParticipantBId"", ""ParticipantBId"" = ""ParticipantAId"" WHERE ""ParticipantAId"" > ""ParticipantBId"";");

            migrationBuilder.AlterColumn<Guid>(
                name: "CourseId",
                table: "chat_threads",
                type: "uuid",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.CreateIndex(
                name: "IX_chat_threads_ParticipantAId_ParticipantBId",
                table: "chat_threads",
                columns: new[] { "ParticipantAId", "ParticipantBId" },
                unique: true,
                filter: "\"CourseId\" IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_chat_threads_ParticipantAId_ParticipantBId_CourseId",
                table: "chat_threads",
                columns: new[] { "ParticipantAId", "ParticipantBId", "CourseId" },
                unique: true,
                filter: "\"CourseId\" IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_chat_threads_ParticipantBId",
                table: "chat_threads",
                column: "ParticipantBId");

            migrationBuilder.AddForeignKey(
                name: "FK_chat_threads_users_ParticipantAId",
                table: "chat_threads",
                column: "ParticipantAId",
                principalTable: "users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_chat_threads_users_ParticipantBId",
                table: "chat_threads",
                column: "ParticipantBId",
                principalTable: "users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_chat_threads_users_ParticipantAId",
                table: "chat_threads");

            migrationBuilder.DropForeignKey(
                name: "FK_chat_threads_users_ParticipantBId",
                table: "chat_threads");

            migrationBuilder.DropIndex(
                name: "IX_chat_threads_ParticipantAId_ParticipantBId",
                table: "chat_threads");

            migrationBuilder.DropIndex(
                name: "IX_chat_threads_ParticipantAId_ParticipantBId_CourseId",
                table: "chat_threads");

            migrationBuilder.DropIndex(
                name: "IX_chat_threads_ParticipantBId",
                table: "chat_threads");

            migrationBuilder.RenameColumn(
                name: "ParticipantBId",
                table: "chat_threads",
                newName: "StudentId");

            // The original (student, creator) ordering cannot be recovered once the pair
            // has been normalised, so reverting may leave the two ids swapped. Harmless for
            // membership checks, which test both columns.
            migrationBuilder.RenameColumn(
                name: "ParticipantAId",
                table: "chat_threads",
                newName: "CreatorId");

            migrationBuilder.AlterColumn<Guid>(
                name: "CourseId",
                table: "chat_threads",
                type: "uuid",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_chat_threads_CreatorId",
                table: "chat_threads",
                column: "CreatorId");

            migrationBuilder.CreateIndex(
                name: "IX_chat_threads_StudentId_CreatorId_CourseId",
                table: "chat_threads",
                columns: new[] { "StudentId", "CreatorId", "CourseId" },
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_chat_threads_users_CreatorId",
                table: "chat_threads",
                column: "CreatorId",
                principalTable: "users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_chat_threads_users_StudentId",
                table: "chat_threads",
                column: "StudentId",
                principalTable: "users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);
        }
    }
}
