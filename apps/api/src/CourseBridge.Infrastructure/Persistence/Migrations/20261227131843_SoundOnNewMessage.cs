using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CourseBridge.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class SoundOnNewMessage : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "SoundOnNewMessage",
                table: "user_preferences",
                type: "boolean",
                // The property defaults to true; EF scaffolds the CLR default instead,
                // which would leave every existing account with the sound off while the
                // code believes it is on.
                nullable: false,
                defaultValue: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "SoundOnNewMessage",
                table: "user_preferences");
        }
    }
}
