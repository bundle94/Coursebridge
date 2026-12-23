using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace CourseBridge.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddCreatorReviewReplies : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "RepliedAt",
                table: "course_reviews",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ReplyAuthorId",
                table: "course_reviews",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ReplyBody",
                table: "course_reviews",
                type: "character varying(2000)",
                maxLength: 2000,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "ReplyUpdatedAt",
                table: "course_reviews",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.InsertData(
                table: "role_permissions",
                columns: new[] { "Id", "MinimumTier", "Permission", "Role" },
                values: new object[,]
                {
                    { 2026, 1, 26, 2 },
                    { 3026, 1, 26, 3 }
                });

            migrationBuilder.CreateIndex(
                name: "IX_course_reviews_ReplyAuthorId",
                table: "course_reviews",
                column: "ReplyAuthorId");

            migrationBuilder.AddForeignKey(
                name: "FK_course_reviews_users_ReplyAuthorId",
                table: "course_reviews",
                column: "ReplyAuthorId",
                principalTable: "users",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_course_reviews_users_ReplyAuthorId",
                table: "course_reviews");

            migrationBuilder.DropIndex(
                name: "IX_course_reviews_ReplyAuthorId",
                table: "course_reviews");

            migrationBuilder.DeleteData(
                table: "role_permissions",
                keyColumn: "Id",
                keyValue: 2026);

            migrationBuilder.DeleteData(
                table: "role_permissions",
                keyColumn: "Id",
                keyValue: 3026);

            migrationBuilder.DropColumn(
                name: "RepliedAt",
                table: "course_reviews");

            migrationBuilder.DropColumn(
                name: "ReplyAuthorId",
                table: "course_reviews");

            migrationBuilder.DropColumn(
                name: "ReplyBody",
                table: "course_reviews");

            migrationBuilder.DropColumn(
                name: "ReplyUpdatedAt",
                table: "course_reviews");
        }
    }
}
