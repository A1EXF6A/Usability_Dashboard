using System;

namespace Application.DTOs
{
    public class InterfaceEvaluationDto
    {
        public Guid Id { get; set; }
        public Guid TestPlanId { get; set; }
        public string TargetUrl { get; set; } = string.Empty;
        public string InterfaceNotes { get; set; } = string.Empty;
        public string OriginalHtml { get; set; } = string.Empty;
        public string ScreenshotBase64 { get; set; } = string.Empty;
        public string ScreenshotMimeType { get; set; } = string.Empty;
        public string HeuristicsJson { get; set; } = "[]";
        public string GestaltJson { get; set; } = "[]";
        public string DcuJson { get; set; } = "{}";
        public string SusJson { get; set; } = "{}";
        public string AiSummary { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; }
        public DateTime? UpdatedAt { get; set; }
    }

    public class SaveInterfaceEvaluationDto
    {
        public string TargetUrl { get; set; } = string.Empty;
        public string InterfaceNotes { get; set; } = string.Empty;
        public string OriginalHtml { get; set; } = string.Empty;
        public string ScreenshotBase64 { get; set; } = string.Empty;
        public string ScreenshotMimeType { get; set; } = string.Empty;
        public string HeuristicsJson { get; set; } = "[]";
        public string GestaltJson { get; set; } = "[]";
        public string DcuJson { get; set; } = "{}";
        public string SusJson { get; set; } = "{}";
        public string AiSummary { get; set; } = string.Empty;
    }

    public class AnalyzeInterfaceRequestDto
    {
        public string TargetUrl { get; set; } = string.Empty;
        public string InterfaceNotes { get; set; } = string.Empty;
        public string OriginalHtml { get; set; } = string.Empty;
        public string ScreenshotBase64 { get; set; } = string.Empty;
        public string ScreenshotMimeType { get; set; } = string.Empty;
        // Revisión previa hecha manualmente por el equipo evaluador
        public string HeuristicsJson { get; set; } = "[]";
        public string GestaltJson { get; set; } = "[]";
        public string DcuJson { get; set; } = "{}";
        public string SusJson { get; set; } = "{}";
    }

    public class AiInterfaceAnalysisResponseDto
    {
        public string Summary { get; set; } = string.Empty;
        public string HumanReviewFeedback { get; set; } = string.Empty;
        public string HeuristicsJson { get; set; } = "[]";
        public string GestaltJson { get; set; } = "[]";
        public string SuggestedFindingsJson { get; set; } = "[]";
        public string GenerationMode { get; set; } = "Gemini AI";
    }
}
