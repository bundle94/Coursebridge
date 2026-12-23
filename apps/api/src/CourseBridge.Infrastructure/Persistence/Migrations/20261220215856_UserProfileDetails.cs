using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CourseBridge.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class UserProfileDetails : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "ProfileCompletedAt",
                table: "users",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "user_interests",
                columns: table => new
                {
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    CategoryId = table.Column<int>(type: "integer", nullable: false),
                    AddedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_user_interests", x => new { x.UserId, x.CategoryId });
                    table.ForeignKey(
                        name: "FK_user_interests_course_categories_CategoryId",
                        column: x => x.CategoryId,
                        principalTable: "course_categories",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_user_interests_users_UserId",
                        column: x => x.UserId,
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "user_profile_details",
                columns: table => new
                {
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    CountryCode = table.Column<string>(type: "character(2)", fixedLength: true, maxLength: 2, nullable: true),
                    City = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: true),
                    PreferredLanguage = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: true),
                    AgeBand = table.Column<int>(type: "integer", nullable: true),
                    Gender = table.Column<int>(type: "integer", nullable: true),
                    GenderSelfDescribed = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: true),
                    PrimaryGoal = table.Column<int>(type: "integer", nullable: true),
                    ExperienceLevel = table.Column<int>(type: "integer", nullable: true),
                    JobRole = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: true),
                    Industry = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: true),
                    HeardAboutUs = table.Column<int>(type: "integer", nullable: true),
                    YearsTeaching = table.Column<int>(type: "integer", nullable: true),
                    ExistingAudience = table.Column<int>(type: "integer", nullable: true),
                    Motivation = table.Column<int>(type: "integer", nullable: true),
                    Organisation = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: true),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_user_profile_details", x => x.UserId);
                    table.ForeignKey(
                        name: "FK_user_profile_details_users_UserId",
                        column: x => x.UserId,
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_user_interests_CategoryId",
                table: "user_interests",
                column: "CategoryId");

            migrationBuilder.CreateIndex(
                name: "IX_user_profile_details_AgeBand",
                table: "user_profile_details",
                column: "AgeBand");

            migrationBuilder.CreateIndex(
                name: "IX_user_profile_details_CountryCode",
                table: "user_profile_details",
                column: "CountryCode");

            migrationBuilder.CreateIndex(
                name: "IX_user_profile_details_HeardAboutUs",
                table: "user_profile_details",
                column: "HeardAboutUs");

            migrationBuilder.CreateIndex(
                name: "IX_user_profile_details_PrimaryGoal",
                table: "user_profile_details",
                column: "PrimaryGoal");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "user_interests");

            migrationBuilder.DropTable(
                name: "user_profile_details");

            migrationBuilder.DropColumn(
                name: "ProfileCompletedAt",
                table: "users");
        }
    }
}
