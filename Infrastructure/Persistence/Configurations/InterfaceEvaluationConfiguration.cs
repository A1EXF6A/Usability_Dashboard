using Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Infrastructure.Persistence.Configurations
{
    public class InterfaceEvaluationConfiguration : IEntityTypeConfiguration<InterfaceEvaluation>
    {
        public void Configure(EntityTypeBuilder<InterfaceEvaluation> builder)
        {
            builder.HasKey(x => x.Id);

            builder.Property(x => x.TargetUrl).HasMaxLength(1000);
            builder.Property(x => x.ScreenshotMimeType).HasMaxLength(100);
            builder.Property(x => x.InterfaceNotes).HasColumnType("text");
            builder.Property(x => x.OriginalHtml).HasColumnType("text");
            builder.Property(x => x.ScreenshotBase64).HasColumnType("text");
            builder.Property(x => x.HeuristicsJson).HasColumnType("text");
            builder.Property(x => x.GestaltJson).HasColumnType("text");
            builder.Property(x => x.DcuJson).HasColumnType("text");
            builder.Property(x => x.SusJson).HasColumnType("text");
            builder.Property(x => x.AiSummary).HasColumnType("text");

            builder.HasOne(x => x.TestPlan)
                .WithOne(x => x.InterfaceEvaluation)
                .HasForeignKey<InterfaceEvaluation>(x => x.TestPlanId)
                .OnDelete(DeleteBehavior.Cascade);
        }
    }
}
