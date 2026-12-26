using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CourseBridge.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AdvertNotSkippable : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "NotSkippable",
                table: "adverts",
                type: "boolean",
                nullable: false,
                defaultValue: false);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "NotSkippable",
                table: "adverts");
        }
    }
}
