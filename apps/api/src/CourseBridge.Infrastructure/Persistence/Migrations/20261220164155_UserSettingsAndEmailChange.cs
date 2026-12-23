using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CourseBridge.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class UserSettingsAndEmailChange : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "email_change_requests",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    NewEmail = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: false),
                    OtpHash = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: false),
                    ExpiresAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    Attempts = table.Column<int>(type: "integer", nullable: false),
                    Completed = table.Column<bool>(type: "boolean", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_email_change_requests", x => x.Id);
                    table.ForeignKey(
                        name: "FK_email_change_requests_users_UserId",
                        column: x => x.UserId,
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "user_preferences",
                columns: table => new
                {
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    TimeZoneId = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    ReviewVisibility = table.Column<int>(type: "integer", nullable: false),
                    ShowProfilePublicly = table.Column<bool>(type: "boolean", nullable: false),
                    AvailableForMessages = table.Column<bool>(type: "boolean", nullable: false),
                    NotifyDesktopCalls = table.Column<bool>(type: "boolean", nullable: false),
                    EmailOnNewMessage = table.Column<bool>(type: "boolean", nullable: false),
                    EmailOnCourseDecision = table.Column<bool>(type: "boolean", nullable: false),
                    EmailOnNewCourseReview = table.Column<bool>(type: "boolean", nullable: false),
                    EmailOnLiveClassScheduled = table.Column<bool>(type: "boolean", nullable: false),
                    PlaybackSpeed = table.Column<decimal>(type: "numeric(3,2)", precision: 3, scale: 2, nullable: false),
                    AutoplayNextLesson = table.Column<bool>(type: "boolean", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_user_preferences", x => x.UserId);
                    table.ForeignKey(
                        name: "FK_user_preferences_users_UserId",
                        column: x => x.UserId,
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_email_change_requests_UserId",
                table: "email_change_requests",
                column: "UserId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "email_change_requests");

            migrationBuilder.DropTable(
                name: "user_preferences");
        }
    }
}
