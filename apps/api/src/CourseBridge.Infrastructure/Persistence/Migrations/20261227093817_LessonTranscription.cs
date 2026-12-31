using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CourseBridge.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class LessonTranscription : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "TranscribedAt",
                table: "lessons",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "TranscriptionAttempts",
                table: "lessons",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "TranscriptionError",
                table: "lessons",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            // TranscriptionStatus.None is 1, not 0. EF defaults a new non-nullable column
            // to the CLR default, which for an enum starting at 1 is a value the enum does
            // not have - so every existing lesson would carry an unreadable status.
            migrationBuilder.AddColumn<int>(
                name: "TranscriptionStatus",
                table: "lessons",
                type: "integer",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.Sql(@"UPDATE lessons SET ""TranscriptionStatus"" = 1 WHERE ""TranscriptionStatus"" = 0;");

            migrationBuilder.CreateIndex(
                name: "IX_lessons_TranscriptionStatus",
                table: "lessons",
                column: "TranscriptionStatus");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_lessons_TranscriptionStatus",
                table: "lessons");

            migrationBuilder.DropColumn(
                name: "TranscribedAt",
                table: "lessons");

            migrationBuilder.DropColumn(
                name: "TranscriptionAttempts",
                table: "lessons");

            migrationBuilder.DropColumn(
                name: "TranscriptionError",
                table: "lessons");

            migrationBuilder.DropColumn(
                name: "TranscriptionStatus",
                table: "lessons");
        }
    }
}
