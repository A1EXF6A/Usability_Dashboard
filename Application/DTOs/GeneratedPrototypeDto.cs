using System;

namespace Application.DTOs
{
    public class GeneratedPrototypeDto
    {
        public Guid Id { get; set; }
        public Guid TestPlanId { get; set; }
        public int Version { get; set; }
        public string Title { get; set; } = string.Empty;
        public string PromptUsed { get; set; } = string.Empty;
        public string HtmlCode { get; set; } = string.Empty;
        public string ChangesSummaryJson { get; set; } = "[]";
        public string GenerationMode { get; set; } = "Gemini AI";
        public DateTime CreatedAt { get; set; }
    }

    public class GeneratePrototypeRequestDto
    {
        public Guid TestPlanId { get; set; }
        public string? CustomInstructions { get; set; }
        public Guid? BasePrototypeId { get; set; }
    }
}
