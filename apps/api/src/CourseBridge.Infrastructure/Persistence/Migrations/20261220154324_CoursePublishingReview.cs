using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CourseBridge.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class CoursePublishingReview : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "ReviewStatus",
                table: "courses",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "ReviewedAt",
                table: "courses",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ReviewedById",
                table: "courses",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "SubmittedForReviewAt",
                table: "courses",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "course_review_notes",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    CourseId = table.Column<Guid>(type: "uuid", nullable: false),
                    LessonId = table.Column<Guid>(type: "uuid", nullable: true),
                    Body = table.Column<string>(type: "character varying(2000)", maxLength: 2000, nullable: false),
                    Decision = table.Column<int>(type: "integer", nullable: false),
                    AuthorId = table.Column<Guid>(type: "uuid", nullable: true),
                    AuthorName = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_course_review_notes", x => x.Id);
                    table.ForeignKey(
                        name: "FK_course_review_notes_courses_CourseId",
                        column: x => x.CourseId,
                        principalTable: "courses",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_course_review_notes_lessons_LessonId",
                        column: x => x.LessonId,
                        principalTable: "lessons",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_course_review_notes_users_AuthorId",
                        column: x => x.AuthorId,
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.InsertData(
                table: "role_permissions",
                columns: new[] { "Id", "MinimumTier", "Permission", "Role" },
                values: new object[] { 3044, 1, 44, 3 });

            migrationBuilder.CreateIndex(
                name: "IX_courses_ReviewedById",
                table: "courses",
                column: "ReviewedById");

            migrationBuilder.CreateIndex(
                name: "IX_courses_ReviewStatus_SubmittedForReviewAt",
                table: "courses",
                columns: new[] { "ReviewStatus", "SubmittedForReviewAt" });

            migrationBuilder.CreateIndex(
                name: "IX_course_review_notes_AuthorId",
                table: "course_review_notes",
                column: "AuthorId");

            migrationBuilder.CreateIndex(
                name: "IX_course_review_notes_CourseId_CreatedAt",
                table: "course_review_notes",
                columns: new[] { "CourseId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_course_review_notes_LessonId",
                table: "course_review_notes",
                column: "LessonId");

            migrationBuilder.AddForeignKey(
                name: "FK_courses_users_ReviewedById",
                table: "courses",
                column: "ReviewedById",
                principalTable: "users",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            // Courses already live were published before review existed; treat them as
            // approved rather than yanking them off the catalogue. Everything else becomes a
            // draft. Runs last, once every column above exists. (3 = Approved, 1 = Draft.)
            migrationBuilder.Sql(
                @"UPDATE courses SET ""ReviewStatus"" = CASE WHEN ""IsPublished"" THEN 3 ELSE 1 END, ""ReviewedAt"" = CASE WHEN ""IsPublished"" THEN now() ELSE NULL END;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_courses_users_ReviewedById",
                table: "courses");

            migrationBuilder.DropTable(
                name: "course_review_notes");

            migrationBuilder.DropIndex(
                name: "IX_courses_ReviewedById",
                table: "courses");

            migrationBuilder.DropIndex(
                name: "IX_courses_ReviewStatus_SubmittedForReviewAt",
                table: "courses");

            migrationBuilder.DeleteData(
                table: "role_permissions",
                keyColumn: "Id",
                keyValue: 3044);

            migrationBuilder.DropColumn(
                name: "ReviewStatus",
                table: "courses");

            migrationBuilder.DropColumn(
                name: "ReviewedAt",
                table: "courses");

            migrationBuilder.DropColumn(
                name: "ReviewedById",
                table: "courses");

            migrationBuilder.DropColumn(
                name: "SubmittedForReviewAt",
                table: "courses");
        }
    }
}
