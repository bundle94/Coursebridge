using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CourseBridge.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AdvertPriorityAndCoursePromos : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "IsPromoted",
                table: "courses",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<long>(
                name: "PromoClicks",
                table: "courses",
                type: "bigint",
                nullable: false,
                defaultValue: 0L);

            migrationBuilder.AddColumn<long>(
                name: "PromoImpressions",
                table: "courses",
                type: "bigint",
                nullable: false,
                defaultValue: 0L);

            // 1, not the CLR default of 0. Priority is a share of the rotation, and a
            // zero-weight advert would never be drawn - every existing booking would
            // silently stop serving the moment this column appeared.
            migrationBuilder.AddColumn<int>(
                name: "Priority",
                table: "adverts",
                type: "integer",
                nullable: false,
                defaultValue: 1);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "IsPromoted",
                table: "courses");

            migrationBuilder.DropColumn(
                name: "PromoClicks",
                table: "courses");

            migrationBuilder.DropColumn(
                name: "PromoImpressions",
                table: "courses");

            migrationBuilder.DropColumn(
                name: "Priority",
                table: "adverts");
        }
    }
}
