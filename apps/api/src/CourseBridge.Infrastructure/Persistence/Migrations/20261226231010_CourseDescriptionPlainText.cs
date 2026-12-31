using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CourseBridge.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class CourseDescriptionPlainText : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "DescriptionText",
                table: "courses",
                type: "text",
                nullable: false,
                defaultValue: "");

            // Everything already in the catalogue was written as plain text, so it is its
            // own searchable form. Without this the column defaults to empty and the
            // catalogue silently stops matching any existing description.
            migrationBuilder.Sql(@"UPDATE courses SET ""DescriptionText"" = ""Description"";");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "DescriptionText",
                table: "courses");
        }
    }
}
