using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddInterfaceEvaluationAndPrototypes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "InterfaceEvaluations",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TestPlanId = table.Column<Guid>(type: "uuid", nullable: false),
                    TargetUrl = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: false),
                    InterfaceNotes = table.Column<string>(type: "text", nullable: false),
                    OriginalHtml = table.Column<string>(type: "text", nullable: false),
                    ScreenshotBase64 = table.Column<string>(type: "text", nullable: false),
                    ScreenshotMimeType = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    HeuristicsJson = table.Column<string>(type: "text", nullable: false),
                    GestaltJson = table.Column<string>(type: "text", nullable: false),
                    DcuJson = table.Column<string>(type: "text", nullable: false),
                    SusJson = table.Column<string>(type: "text", nullable: false),
                    AiSummary = table.Column<string>(type: "text", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    IsActive = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_InterfaceEvaluations", x => x.Id);
                    table.ForeignKey(
                        name: "FK_InterfaceEvaluations_TestPlans_TestPlanId",
                        column: x => x.TestPlanId,
                        principalTable: "TestPlans",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "GeneratedPrototypes",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TestPlanId = table.Column<Guid>(type: "uuid", nullable: false),
                    Version = table.Column<int>(type: "integer", nullable: false),
                    Title = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    PromptUsed = table.Column<string>(type: "text", nullable: false),
                    HtmlCode = table.Column<string>(type: "text", nullable: false),
                    ChangesSummaryJson = table.Column<string>(type: "text", nullable: false),
                    GenerationMode = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    IsActive = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GeneratedPrototypes", x => x.Id);
                    table.ForeignKey(
                        name: "FK_GeneratedPrototypes_TestPlans_TestPlanId",
                        column: x => x.TestPlanId,
                        principalTable: "TestPlans",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_InterfaceEvaluations_TestPlanId",
                table: "InterfaceEvaluations",
                column: "TestPlanId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_GeneratedPrototypes_TestPlanId",
                table: "GeneratedPrototypes",
                column: "TestPlanId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "GeneratedPrototypes");

            migrationBuilder.DropTable(
                name: "InterfaceEvaluations");
        }
    }
}
