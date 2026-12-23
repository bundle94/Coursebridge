using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace CourseBridge.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class PlatformConfiguration : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "CreatorEarnings",
                table: "enrollments",
                type: "numeric(10,2)",
                precision: 10,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<decimal>(
                name: "PlatformFee",
                table: "enrollments",
                type: "numeric(10,2)",
                precision: 10,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.CreateTable(
                name: "course_categories",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    Name = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    Slug = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    Position = table.Column<int>(type: "integer", nullable: false),
                    IsActive = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_course_categories", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "platform_settings",
                columns: table => new
                {
                    Key = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    Value = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedById = table.Column<Guid>(type: "uuid", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_platform_settings", x => x.Key);
                    table.ForeignKey(
                        name: "FK_platform_settings_users_UpdatedById",
                        column: x => x.UpdatedById,
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.InsertData(
                table: "course_categories",
                columns: new[] { "Id", "IsActive", "Name", "Position", "Slug" },
                values: new object[,]
                {
                    { 1, true, "General", 1, "general" },
                    { 2, true, "Design", 2, "design" },
                    { 3, true, "Engineering", 3, "engineering" },
                    { 4, true, "Business", 4, "business" },
                    { 5, true, "Data", 5, "data" },
                    { 6, true, "Languages", 6, "languages" },
                    { 7, true, "Wellbeing", 7, "wellbeing" }
                });

            // Commission did not exist when these enrolments were taken, so the creator kept
            // the whole amount. Backfilling to zero earnings would understate what they are
            // owed; the fee only applies from here on.
            migrationBuilder.Sql(
                @"UPDATE enrollments SET ""CreatorEarnings"" = ""AmountPaid"", ""PlatformFee"" = 0 WHERE ""AmountPaid"" > 0;");

            migrationBuilder.CreateIndex(
                name: "IX_course_categories_Slug",
                table: "course_categories",
                column: "Slug",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_platform_settings_UpdatedById",
                table: "platform_settings",
                column: "UpdatedById");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "course_categories");

            migrationBuilder.DropTable(
                name: "platform_settings");

            migrationBuilder.DropColumn(
                name: "CreatorEarnings",
                table: "enrollments");

            migrationBuilder.DropColumn(
                name: "PlatformFee",
                table: "enrollments");
        }
    }
}
