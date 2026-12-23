using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CourseBridge.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ChatThreadCreatedBy : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "CreatedById",
                table: "chat_threads",
                type: "uuid",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CreatedById",
                table: "chat_threads");
        }
    }
}
