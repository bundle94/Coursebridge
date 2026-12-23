using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CourseBridge.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class DailyWatchByCourse : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Rows written before this migration recorded no course, so there is nothing to
            // point the new foreign key at - they would all take Guid.Empty and fail it.
            // They are a running total only, with no detail worth salvaging, so they go.
            migrationBuilder.Sql("DELETE FROM daily_watch;");

            migrationBuilder.DropPrimaryKey(
                name: "PK_daily_watch",
                table: "daily_watch");

            migrationBuilder.AddColumn<Guid>(
                name: "CourseId",
                table: "daily_watch",
                type: "uuid",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"));

            migrationBuilder.AddPrimaryKey(
                name: "PK_daily_watch",
                table: "daily_watch",
                columns: new[] { "UserId", "Day", "CourseId" });

            migrationBuilder.CreateIndex(
                name: "IX_daily_watch_CourseId",
                table: "daily_watch",
                column: "CourseId");

            migrationBuilder.AddForeignKey(
                name: "FK_daily_watch_courses_CourseId",
                table: "daily_watch",
                column: "CourseId",
                principalTable: "courses",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_daily_watch_courses_CourseId",
                table: "daily_watch");

            migrationBuilder.DropPrimaryKey(
                name: "PK_daily_watch",
                table: "daily_watch");

            migrationBuilder.DropIndex(
                name: "IX_daily_watch_CourseId",
                table: "daily_watch");

            migrationBuilder.DropColumn(
                name: "CourseId",
                table: "daily_watch");

            migrationBuilder.AddPrimaryKey(
                name: "PK_daily_watch",
                table: "daily_watch",
                columns: new[] { "UserId", "Day" });
        }
    }
}
