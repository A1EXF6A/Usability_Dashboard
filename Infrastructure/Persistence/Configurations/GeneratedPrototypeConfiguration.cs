using Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Infrastructure.Persistence.Configurations
{
    public class GeneratedPrototypeConfiguration : IEntityTypeConfiguration<GeneratedPrototype>
    {
        public void Configure(EntityTypeBuilder<GeneratedPrototype> builder)
        {
            builder.HasKey(x => x.Id);

            builder.Property(x => x.Title).IsRequired().HasMaxLength(300);
            builder.Property(x => x.GenerationMode).HasMaxLength(100);
            builder.Property(x => x.PromptUsed).HasColumnType("text");
            builder.Property(x => x.HtmlCode).HasColumnType("text");
            builder.Property(x => x.ChangesSummaryJson).HasColumnType("text");

            builder.HasOne(x => x.TestPlan)
                .WithMany(x => x.GeneratedPrototypes)
                .HasForeignKey(x => x.TestPlanId)
                .OnDelete(DeleteBehavior.Cascade);
        }
    }
}
