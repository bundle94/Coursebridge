using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CourseBridge.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class UserInterestCascade : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_user_interests_course_categories_CategoryId",
                table: "user_interests");

            migrationBuilder.AddForeignKey(
                name: "FK_user_interests_course_categories_CategoryId",
                table: "user_interests",
                column: "CategoryId",
                principalTable: "course_categories",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_user_interests_course_categories_CategoryId",
                table: "user_interests");

            migrationBuilder.AddForeignKey(
                name: "FK_user_interests_course_categories_CategoryId",
                table: "user_interests",
                column: "CategoryId",
                principalTable: "course_categories",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }
    }
}
