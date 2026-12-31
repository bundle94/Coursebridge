using System;
using System.Collections.Generic;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CourseBridge.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class CoursePrerequisiteLinks : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "course_prerequisites",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    CourseId = table.Column<Guid>(type: "uuid", nullable: false),
                    Text = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    LinkedCourseId = table.Column<Guid>(type: "uuid", nullable: true),
                    Position = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_course_prerequisites", x => x.Id);
                    table.ForeignKey(
                        name: "FK_course_prerequisites_courses_CourseId",
                        column: x => x.CourseId,
                        principalTable: "courses",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_course_prerequisites_courses_LinkedCourseId",
                        column: x => x.LinkedCourseId,
                        principalTable: "courses",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateIndex(
                name: "IX_course_prerequisites_CourseId_Position",
                table: "course_prerequisites",
                columns: new[] { "CourseId", "Position" });

            migrationBuilder.CreateIndex(
                name: "IX_course_prerequisites_LinkedCourseId",
                table: "course_prerequisites",
                column: "LinkedCourseId");

            // Carry the existing text[] across before the column goes. Scaffolding dropped
            // it first, which would have thrown away every prerequisite already written.
            // ordinality preserves the order the creator put them in.
            migrationBuilder.Sql(@"
                INSERT INTO course_prerequisites (""Id"", ""CourseId"", ""Text"", ""LinkedCourseId"", ""Position"")
                SELECT gen_random_uuid(), c.""Id"", p.text, NULL, p.ord
                FROM courses c
                CROSS JOIN LATERAL unnest(c.""Prerequisites"") WITH ORDINALITY AS p(text, ord)
                WHERE btrim(p.text) <> '';");

            migrationBuilder.DropColumn(
                name: "Prerequisites",
                table: "courses");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "course_prerequisites");

            migrationBuilder.AddColumn<List<string>>(
                name: "Prerequisites",
                table: "courses",
                type: "text[]",
                nullable: false);
        }
    }
}
