using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CourseBridge.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class DiscountCodes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "DiscountAmount",
                table: "enrollments",
                type: "numeric(10,2)",
                precision: 10,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<Guid>(
                name: "DiscountCodeId",
                table: "enrollments",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "DiscountCodeUsed",
                table: "enrollments",
                type: "character varying(40)",
                maxLength: 40,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "discount_codes",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Code = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    Label = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    Kind = table.Column<int>(type: "integer", nullable: false),
                    Value = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: false),
                    CourseId = table.Column<Guid>(type: "uuid", nullable: true),
                    StartsAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    EndsAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    MaxRedemptions = table.Column<int>(type: "integer", nullable: false),
                    Redemptions = table.Column<int>(type: "integer", nullable: false),
                    IsActive = table.Column<bool>(type: "boolean", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_discount_codes", x => x.Id);
                    table.ForeignKey(
                        name: "FK_discount_codes_courses_CourseId",
                        column: x => x.CourseId,
                        principalTable: "courses",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_enrollments_DiscountCodeId",
                table: "enrollments",
                column: "DiscountCodeId");

            migrationBuilder.CreateIndex(
                name: "IX_discount_codes_Code",
                table: "discount_codes",
                column: "Code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_discount_codes_CourseId",
                table: "discount_codes",
                column: "CourseId");

            migrationBuilder.AddForeignKey(
                name: "FK_enrollments_discount_codes_DiscountCodeId",
                table: "enrollments",
                column: "DiscountCodeId",
                principalTable: "discount_codes",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_enrollments_discount_codes_DiscountCodeId",
                table: "enrollments");

            migrationBuilder.DropTable(
                name: "discount_codes");

            migrationBuilder.DropIndex(
                name: "IX_enrollments_DiscountCodeId",
                table: "enrollments");

            migrationBuilder.DropColumn(
                name: "DiscountAmount",
                table: "enrollments");

            migrationBuilder.DropColumn(
                name: "DiscountCodeId",
                table: "enrollments");

            migrationBuilder.DropColumn(
                name: "DiscountCodeUsed",
                table: "enrollments");
        }
    }
}
