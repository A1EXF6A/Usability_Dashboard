using System;
using System.Collections.Generic;

namespace Application.DTOs
{
    public class DashboardMatricesDto
    {
        public Guid TestPlanId { get; set; }
        public string ProjectName { get; set; } = string.Empty;
        public List<MatrixTaskHeaderDto> Tasks { get; set; } = new();
        public List<ParticipantTaskRowDto> ParticipantTaskMatrix { get; set; } = new();
        public List<PriorityMatrixItemDto> PriorityMatrix { get; set; } = new();
        public MethodSummaryMatrixDto MethodSummary { get; set; } = new();
        public List<TraceabilityRowDto> TraceabilityMatrix { get; set; } = new();
    }

    public class MatrixTaskHeaderDto
    {
        public Guid TaskId { get; set; }
        public int TaskNumber { get; set; }
        public string Scenario { get; set; } = string.Empty;
        public int MaxTimeSeconds { get; set; }
    }

    public class ParticipantTaskRowDto
    {
        public Guid ParticipantId { get; set; }
        public string ParticipantName { get; set; } = string.Empty;
        public string ParticipantProfile { get; set; } = string.Empty;
        public string Platform { get; set; } = string.Empty;
        public List<ParticipantTaskCellDto> Cells { get; set; } = new();
    }

    public class ParticipantTaskCellDto
    {
        public Guid TaskId { get; set; }
        public int TaskNumber { get; set; }
        public bool Executed { get; set; }
        public bool TaskSuccess { get; set; }
        public int TimeSeconds { get; set; }
        public int MaxTimeSeconds { get; set; }
        public bool ExceededMaxTime { get; set; }
        public int ErrorCount { get; set; }
        public string Severity { get; set; } = "Low";
        public string DetectedProblem { get; set; } = string.Empty;
    }

    public class PriorityMatrixItemDto
    {
        public Guid FindingId { get; set; }
        public string Description { get; set; } = string.Empty;
        public string Category { get; set; } = string.Empty;
        public string Tool { get; set; } = string.Empty;
        public string Severity { get; set; } = string.Empty;
        public string Priority { get; set; } = string.Empty;
        public string Frequency { get; set; } = string.Empty;
        public int FrequencyScore { get; set; } // 1 = Baja, 2 = Media, 3 = Alta
        public int SeverityScore { get; set; }  // 1 = Low, 2 = Medium, 3 = High, 4 = Critical
        public string Quadrant { get; set; } = string.Empty; // Crítico Inmediato | Alta Prioridad | Mejora Rápida | Seguimiento
        public string Recommendation { get; set; } = string.Empty;
        public int ActionsCount { get; set; }
        public int ResolvedActionsCount { get; set; }
    }

    public class MethodSummaryMatrixDto
    {
        public bool HasEvaluation { get; set; }
        public string HeuristicsJson { get; set; } = "[]";
        public string GestaltJson { get; set; } = "[]";
        public string SusJson { get; set; } = "{}";
        public int AccessibilityTotal { get; set; }
        public int AccessibilityResolved { get; set; }
    }

    public class TraceabilityRowDto
    {
        public Guid FindingId { get; set; }
        public string OriginTool { get; set; } = string.Empty;
        public string Category { get; set; } = string.Empty;
        public string FindingDescription { get; set; } = string.Empty;
        public string Severity { get; set; } = string.Empty;
        public string Priority { get; set; } = string.Empty;
        public string Recommendation { get; set; } = string.Empty;
        public List<string> ImprovementActions { get; set; } = new();
        public List<string> ActionStatuses { get; set; } = new();
        public List<string> LinkedUserStories { get; set; } = new();
    }
}
