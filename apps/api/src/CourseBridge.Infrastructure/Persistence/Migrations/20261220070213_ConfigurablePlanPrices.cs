using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace CourseBridge.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ConfigurablePlanPrices : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "MonthlyPrice",
                table: "subscriptions",
                type: "numeric(10,2)",
                precision: 10,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.CreateTable(
                name: "plan_prices",
                columns: table => new
                {
                    Tier = table.Column<int>(type: "integer", nullable: false),
                    MonthlyPrice = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: false),
                    Currency = table.Column<string>(type: "character varying(3)", maxLength: 3, nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedById = table.Column<Guid>(type: "uuid", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_plan_prices", x => x.Tier);
                    table.ForeignKey(
                        name: "FK_plan_prices_users_UpdatedById",
                        column: x => x.UpdatedById,
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.InsertData(
                table: "plan_prices",
                columns: new[] { "Tier", "Currency", "MonthlyPrice", "UpdatedAt", "UpdatedById" },
                values: new object[,]
                {
                    { 1, "EUR", 0m, new DateTimeOffset(new DateTime(1970, 1, 1, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)), null },
                    { 2, "EUR", 12m, new DateTimeOffset(new DateTime(1970, 1, 1, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)), null },
                    { 3, "EUR", 29m, new DateTimeOffset(new DateTime(1970, 1, 1, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)), null }
                });

            // The new column lands at 0, which would read as "every existing subscriber pays
            // nothing". Backfill each subscription from the seeded price for its tier; from
            // here on the value is snapshotted when the subscription is created.
            migrationBuilder.Sql(
                @"UPDATE subscriptions s SET ""MonthlyPrice"" = p.""MonthlyPrice"" FROM plan_prices p WHERE p.""Tier"" = s.""Tier"";");

            migrationBuilder.CreateIndex(
                name: "IX_plan_prices_UpdatedById",
                table: "plan_prices",
                column: "UpdatedById");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "plan_prices");

            migrationBuilder.DropColumn(
                name: "MonthlyPrice",
                table: "subscriptions");
        }
    }
}
