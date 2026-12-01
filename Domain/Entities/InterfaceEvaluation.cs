using Domain.Common;
using System;

namespace Domain.Entities
{
    public class InterfaceEvaluation : BaseEntity
    {
        public Guid TestPlanId { get; set; }

        public string TargetUrl { get; set; } = string.Empty;
        public string InterfaceNotes { get; set; } = string.Empty;
        public string OriginalHtml { get; set; } = string.Empty;
        public string ScreenshotBase64 { get; set; } = string.Empty;
        public string ScreenshotMimeType { get; set; } = string.Empty;

        // JSON arrays/objects para los métodos de clase IHC
        public string HeuristicsJson { get; set; } = "[]";
        public string GestaltJson { get; set; } = "[]";
        public string DcuJson { get; set; } = "{}";
        public string SusJson { get; set; } = "{}";
        public string AiSummary { get; set; } = string.Empty;

        public TestPlan TestPlan { get; set; } = null!;
    }
}
