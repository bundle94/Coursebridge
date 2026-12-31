using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CourseBridge.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddCourseSections : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "SectionId",
                table: "lessons",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "course_sections",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    CourseId = table.Column<Guid>(type: "uuid", nullable: false),
                    Title = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    Position = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_course_sections", x => x.Id);
                    table.ForeignKey(
                        name: "FK_course_sections_courses_CourseId",
                        column: x => x.CourseId,
                        principalTable: "courses",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_lessons_SectionId",
                table: "lessons",
                column: "SectionId");

            migrationBuilder.CreateIndex(
                name: "IX_course_sections_CourseId_Position",
                table: "course_sections",
                columns: new[] { "CourseId", "Position" });

            migrationBuilder.AddForeignKey(
                name: "FK_lessons_course_sections_SectionId",
                table: "lessons",
                column: "SectionId",
                principalTable: "course_sections",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_lessons_course_sections_SectionId",
                table: "lessons");

            migrationBuilder.DropTable(
                name: "course_sections");

            migrationBuilder.DropIndex(
                name: "IX_lessons_SectionId",
                table: "lessons");

            migrationBuilder.DropColumn(
                name: "SectionId",
                table: "lessons");
        }
    }
}
