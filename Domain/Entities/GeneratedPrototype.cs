using Domain.Common;
using System;

namespace Domain.Entities
{
    public class GeneratedPrototype : BaseEntity
    {
        public Guid TestPlanId { get; set; }

        public int Version { get; set; } = 1;
        public string Title { get; set; } = string.Empty;
        public string PromptUsed { get; set; } = string.Empty;
        public string HtmlCode { get; set; } = string.Empty;
        public string ChangesSummaryJson { get; set; } = "[]";
        public string GenerationMode { get; set; } = "Gemini AI";

        public TestPlan TestPlan { get; set; } = null!;
    }
}
