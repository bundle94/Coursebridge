using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CourseBridge.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ConfigurationChangeLog : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "configuration_changes",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Area = table.Column<int>(type: "integer", nullable: false),
                    Key = table.Column<string>(type: "character varying(150)", maxLength: 150, nullable: false),
                    Label = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    OldValue = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true),
                    NewValue = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    ChangedById = table.Column<Guid>(type: "uuid", nullable: true),
                    ChangedByName = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    ChangedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_configuration_changes", x => x.Id);
                    table.ForeignKey(
                        name: "FK_configuration_changes_users_ChangedById",
                        column: x => x.ChangedById,
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateIndex(
                name: "IX_configuration_changes_Area_ChangedAt",
                table: "configuration_changes",
                columns: new[] { "Area", "ChangedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_configuration_changes_ChangedAt",
                table: "configuration_changes",
                column: "ChangedAt");

            migrationBuilder.CreateIndex(
                name: "IX_configuration_changes_ChangedById",
                table: "configuration_changes",
                column: "ChangedById");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "configuration_changes");
        }
    }
}
