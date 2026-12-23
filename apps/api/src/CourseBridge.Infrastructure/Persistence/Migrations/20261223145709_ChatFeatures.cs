using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CourseBridge.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ChatFeatures : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_chat_threads_CourseId",
                table: "chat_threads");

            migrationBuilder.DropIndex(
                name: "IX_chat_threads_ParticipantAId_ParticipantBId",
                table: "chat_threads");

            migrationBuilder.DropIndex(
                name: "IX_chat_threads_ParticipantAId_ParticipantBId_CourseId",
                table: "chat_threads");

            migrationBuilder.AlterColumn<Guid>(
                name: "ParticipantBId",
                table: "chat_threads",
                type: "uuid",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AlterColumn<Guid>(
                name: "ParticipantAId",
                table: "chat_threads",
                type: "uuid",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uuid");

            // 1 = Direct. The enum starts at 1, so the CLR default of 0 would leave every
            // existing conversation in a state that matches no kind at all - and they are
            // all direct threads, because groups did not exist before this migration.
            migrationBuilder.AddColumn<int>(
                name: "Kind",
                table: "chat_threads",
                type: "integer",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "DeletedAt",
                table: "chat_messages",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "MediaName",
                table: "chat_messages",
                type: "character varying(260)",
                maxLength: 260,
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "MediaSizeBytes",
                table: "chat_messages",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ReplyToId",
                table: "chat_messages",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "user_blocks",
                columns: table => new
                {
                    BlockerId = table.Column<Guid>(type: "uuid", nullable: false),
                    BlockedId = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_user_blocks", x => new { x.BlockerId, x.BlockedId });
                    table.ForeignKey(
                        name: "FK_user_blocks_users_BlockedId",
                        column: x => x.BlockedId,
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_user_blocks_users_BlockerId",
                        column: x => x.BlockerId,
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_chat_threads_course_group",
                table: "chat_threads",
                column: "CourseId",
                unique: true,
                filter: "\"Kind\" = 2");

            migrationBuilder.CreateIndex(
                name: "IX_chat_threads_ParticipantAId_ParticipantBId",
                table: "chat_threads",
                columns: new[] { "ParticipantAId", "ParticipantBId" },
                unique: true,
                filter: "\"CourseId\" IS NULL AND \"ParticipantAId\" IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_chat_threads_ParticipantAId_ParticipantBId_CourseId",
                table: "chat_threads",
                columns: new[] { "ParticipantAId", "ParticipantBId", "CourseId" },
                unique: true,
                filter: "\"CourseId\" IS NOT NULL AND \"ParticipantAId\" IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_chat_messages_ReplyToId",
                table: "chat_messages",
                column: "ReplyToId");

            migrationBuilder.CreateIndex(
                name: "IX_user_blocks_BlockedId",
                table: "user_blocks",
                column: "BlockedId");

            migrationBuilder.AddForeignKey(
                name: "FK_chat_messages_chat_messages_ReplyToId",
                table: "chat_messages",
                column: "ReplyToId",
                principalTable: "chat_messages",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_chat_messages_chat_messages_ReplyToId",
                table: "chat_messages");

            migrationBuilder.DropTable(
                name: "user_blocks");

            migrationBuilder.DropIndex(
                name: "ix_chat_threads_course_group",
                table: "chat_threads");

            migrationBuilder.DropIndex(
                name: "IX_chat_threads_ParticipantAId_ParticipantBId",
                table: "chat_threads");

            migrationBuilder.DropIndex(
                name: "IX_chat_threads_ParticipantAId_ParticipantBId_CourseId",
                table: "chat_threads");

            migrationBuilder.DropIndex(
                name: "IX_chat_messages_ReplyToId",
                table: "chat_messages");

            migrationBuilder.DropColumn(
                name: "Kind",
                table: "chat_threads");

            migrationBuilder.DropColumn(
                name: "DeletedAt",
                table: "chat_messages");

            migrationBuilder.DropColumn(
                name: "MediaName",
                table: "chat_messages");

            migrationBuilder.DropColumn(
                name: "MediaSizeBytes",
                table: "chat_messages");

            migrationBuilder.DropColumn(
                name: "ReplyToId",
                table: "chat_messages");

            migrationBuilder.AlterColumn<Guid>(
                name: "ParticipantBId",
                table: "chat_threads",
                type: "uuid",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true);

            migrationBuilder.AlterColumn<Guid>(
                name: "ParticipantAId",
                table: "chat_threads",
                type: "uuid",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_chat_threads_CourseId",
                table: "chat_threads",
                column: "CourseId");

            migrationBuilder.CreateIndex(
                name: "IX_chat_threads_ParticipantAId_ParticipantBId",
                table: "chat_threads",
                columns: new[] { "ParticipantAId", "ParticipantBId" },
                unique: true,
                filter: "\"CourseId\" IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_chat_threads_ParticipantAId_ParticipantBId_CourseId",
                table: "chat_threads",
                columns: new[] { "ParticipantAId", "ParticipantBId", "CourseId" },
                unique: true,
                filter: "\"CourseId\" IS NOT NULL");
        }
    }
}
