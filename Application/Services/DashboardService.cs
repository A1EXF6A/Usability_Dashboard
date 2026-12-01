using Application.DTOs;
using Application.Interfaces;
using Domain.Common;
using Domain.Entities;
using Domain.Interfaces;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace Application.Services
{
    public class DashboardService : IDashboardService
    {
        private readonly IRepository<TestPlan> _planRepository;
        private readonly IRepository<TestSession> _sessionRepository;
        private readonly IRepository<Finding> _findingRepository;
        private readonly IRepository<ImprovementAction> _actionRepository;
        private readonly IRepository<InterfaceEvaluation> _evalRepository;
        private readonly IRepository<SprintBacklog> _backlogRepository;

        public DashboardService(
            IRepository<TestPlan> planRepository,
            IRepository<TestSession> sessionRepository,
            IRepository<Finding> findingRepository,
            IRepository<ImprovementAction> actionRepository,
            IRepository<InterfaceEvaluation> evalRepository,
            IRepository<SprintBacklog> backlogRepository)
        {
            _planRepository = planRepository;
            _sessionRepository = sessionRepository;
            _findingRepository = findingRepository;
            _actionRepository = actionRepository;
            _evalRepository = evalRepository;
            _backlogRepository = backlogRepository;
        }

        public async Task<DashboardStatsDto> GetStatsAsync(Guid? testPlanId)
        {
            var sessions = (await _sessionRepository.GetAllWithIncludesAsync(
                x => x.ObservationLogs,
                x => x.Participant
            )).ToList();

            var findings = (await _findingRepository.GetAllAsync()).ToList();
            var actions = (await _actionRepository.GetAllAsync()).ToList();

            if (testPlanId.HasValue)
            {
                sessions = sessions.Where(s => s.TestPlanId == testPlanId.Value).ToList();
                findings = findings.Where(f => f.TestPlanId == testPlanId.Value).ToList();

                var planFindingIds = findings.Select(f => f.Id).ToHashSet();
                actions = actions.Where(a => planFindingIds.Contains(a.FindingId)).ToList();
            }

            var logs = sessions.SelectMany(s => s.ObservationLogs).ToList();

            var totalLogs = logs.Count;
            var successLogs = logs.Count(l => l.TaskSuccess);
            var avgTime = totalLogs > 0 ? logs.Average(l => (double)l.TimeSeconds) : 0;
            var totalErrors = logs.Sum(l => l.ErrorCount);

            var errorsBySeverity = logs
                .GroupBy(l => l.Severity.ToString())
                .Select(g => new ErrorsBySeverityDto(g.Key, g.Sum(l => l.ErrorCount)));

            var successByTask = logs
                .GroupBy(l => l.TestTaskId)
                .Select(g => new SuccessByTaskDto(
                    g.Key,
                    g.Count(),
                    g.Count(l => l.TaskSuccess),
                    g.Average(l => (double)l.TimeSeconds)));

            var statsByPlatform = sessions
                .GroupBy(s => s.PlatformTested)
                .Select(g => new PlatformStatsDto(
                    g.Key,
                    g.SelectMany(s => s.ObservationLogs).Count(),
                    g.SelectMany(s => s.ObservationLogs).Count(l => l.TaskSuccess),
                    g.SelectMany(s => s.ObservationLogs).Any()
                        ? g.SelectMany(s => s.ObservationLogs).Average(l => (double)l.TimeSeconds)
                        : 0
                ));

            return new DashboardStatsDto(
                TotalObservations: totalLogs,
                SuccessRate: totalLogs > 0 ? Math.Round((double)successLogs / totalLogs * 100, 1) : 0,
                AverageTimeSeconds: Math.Round(avgTime, 1),
                TotalErrors: totalErrors,
                TotalFindings: findings.Count,
                CriticalFindings: findings.Count(f => f.Severity == SeverityLevel.Critical),
                ModerateFindings: findings.Count(f => f.Severity == SeverityLevel.Medium),
                TotalActions: actions.Count,
                CompletedActions: actions.Count(a => a.Status == ActionStatus.Resolved || a.Status == ActionStatus.Closed),
                PendingActions: actions.Count(a => a.Status == ActionStatus.Open),
                InProgressActions: actions.Count(a => a.Status == ActionStatus.InProgress),
                ErrorsBySeverity: errorsBySeverity,
                SuccessByTask: successByTask,
                StatsByPlatform: statsByPlatform
            );
        }

        public async Task<DashboardMatricesDto> GetMatricesAsync(Guid testPlanId)
        {
            var plan = await _planRepository.GetByIdWithIncludesAsync(testPlanId, x => x.Tasks);
            if (plan == null)
                throw new KeyNotFoundException("El plan de prueba especificado no existe.");

            var tasks = (plan.Tasks ?? new List<TestTask>())
                .Where(t => t.IsActive)
                .OrderBy(t => t.TaskNumber)
                .ToList();

            var sessions = (await _sessionRepository.GetAllWithIncludesAsync(
                x => x.ObservationLogs,
                x => x.Participant
            )).Where(s => s.TestPlanId == testPlanId).ToList();

            var findings = (await _findingRepository.GetAllWithIncludesAsync(x => x.ImprovementActions))
                .Where(f => f.TestPlanId == testPlanId)
                .OrderByDescending(f => f.Severity)
                .ToList();

            var evaluation = (await _evalRepository.GetAllAsync())
                .FirstOrDefault(e => e.TestPlanId == testPlanId);

            var backlog = (await _backlogRepository.GetAllAsync())
                .FirstOrDefault(b => b.TestPlanId == testPlanId);

            var taskHeaders = tasks.Select(t => new MatrixTaskHeaderDto
            {
                TaskId = t.Id,
                TaskNumber = t.TaskNumber,
                Scenario = t.Scenario,
                MaxTimeSeconds = t.MaxTimeSeconds
            }).ToList();

            // 1. Matriz Participante x Tarea
            var participantTaskRows = sessions.Select(s => new ParticipantTaskRowDto
            {
                ParticipantId = s.ParticipantId,
                ParticipantName = s.Participant?.Name ?? "Participante",
                ParticipantProfile = s.Participant?.Profile ?? "",
                Platform = s.PlatformTested,
                Cells = tasks.Select(t =>
                {
                    var log = s.ObservationLogs?.FirstOrDefault(l => l.TestTaskId == t.Id && l.IsActive);
                    if (log == null)
                    {
                        return new ParticipantTaskCellDto
                        {
                            TaskId = t.Id,
                            TaskNumber = t.TaskNumber,
                            Executed = false,
                            MaxTimeSeconds = t.MaxTimeSeconds
                        };
                    }
                    return new ParticipantTaskCellDto
                    {
                        TaskId = t.Id,
                        TaskNumber = t.TaskNumber,
                        Executed = true,
                        TaskSuccess = log.TaskSuccess,
                        TimeSeconds = log.TimeSeconds,
                        MaxTimeSeconds = t.MaxTimeSeconds,
                        ExceededMaxTime = t.MaxTimeSeconds > 0 && log.TimeSeconds > t.MaxTimeSeconds,
                        ErrorCount = log.ErrorCount,
                        Severity = log.Severity.ToString(),
                        DetectedProblem = log.DetectedProblem ?? ""
                    };
                }).ToList()
            }).ToList();

            // 2. Matriz de Priorización (Severidad vs Frecuencia)
            var priorityMatrix = findings.Select(f =>
            {
                var sevScore = f.Severity switch
                {
                    SeverityLevel.Critical => 4,
                    SeverityLevel.High => 3,
                    SeverityLevel.Medium => 2,
                    _ => 1
                };
                var freqScore = ParseFrequencyScore(f.Frequency);
                var quadrant = (sevScore >= 3, freqScore >= 2) switch
                {
                    (true, true) => "Crítico Inmediato",
                    (true, false) => "Alta Prioridad",
                    (false, true) => "Mejora Rápida",
                    _ => "Seguimiento"
                };

                var activeActions = (f.ImprovementActions ?? new List<ImprovementAction>()).Where(a => a.IsActive).ToList();

                return new PriorityMatrixItemDto
                {
                    FindingId = f.Id,
                    Description = f.Description,
                    Category = f.Category ?? "General",
                    Tool = f.Tool ?? "Observación manual",
                    Severity = f.Severity.ToString(),
                    Priority = f.Priority.ToString(),
                    Frequency = string.IsNullOrWhiteSpace(f.Frequency) ? "N/A" : f.Frequency,
                    FrequencyScore = freqScore,
                    SeverityScore = sevScore,
                    Quadrant = quadrant,
                    Recommendation = f.Recommendation ?? "",
                    ActionsCount = activeActions.Count,
                    ResolvedActionsCount = activeActions.Count(a => a.Status == ActionStatus.Resolved || a.Status == ActionStatus.Closed)
                };
            }).ToList();

            // 3. Resumen de Métodos IHC (Heurísticas, Gestalt, SUS, Accesibilidad)
            var accTools = new[] { "WAVE", "Lighthouse", "Stark", "WAVE + Lighthouse", "Observación manual" };
            var accFindings = findings.Where(f => accTools.Contains(f.Tool)).ToList();

            var methodSummary = new MethodSummaryMatrixDto
            {
                HasEvaluation = evaluation != null,
                HeuristicsJson = evaluation?.HeuristicsJson ?? "[]",
                GestaltJson = evaluation?.GestaltJson ?? "[]",
                SusJson = evaluation?.SusJson ?? "{}",
                AccessibilityTotal = accFindings.Count,
                AccessibilityResolved = accFindings.Count(f => f.Status == ActionStatus.Resolved || f.Status == ActionStatus.Closed)
            };

            // 4. Matriz de Trazabilidad Completa
            var backlogStories = ExtractBacklogStories(backlog?.ContentJson);
            var traceabilityRows = findings.Select((f, idx) =>
            {
                var activeActions = (f.ImprovementActions ?? new List<ImprovementAction>()).Where(a => a.IsActive).ToList();
                var descLower = (f.Description ?? "").ToLowerInvariant();
                var linkedStories = backlogStories
                    .Where(st =>
                        (!string.IsNullOrEmpty(st.origin) && (st.origin.ToLowerInvariant().Contains($"hallazgo #{idx + 1}") ||
                        (descLower.Length >= 12 && st.origin.ToLowerInvariant().Contains(descLower.Substring(0, Math.Min(25, descLower.Length)))))) ||
                        (!string.IsNullOrEmpty(st.title) && descLower.Length >= 12 && st.title.ToLowerInvariant().Contains(descLower.Substring(0, Math.Min(18, descLower.Length)))))
                    .Select(st => $"{st.id}: {st.title}")
                    .ToList();

                return new TraceabilityRowDto
                {
                    FindingId = f.Id,
                    OriginTool = f.Tool ?? "Observación manual",
                    Category = f.Category ?? "General",
                    FindingDescription = f.Description,
                    Severity = f.Severity.ToString(),
                    Priority = f.Priority.ToString(),
                    Recommendation = f.Recommendation ?? "",
                    ImprovementActions = activeActions.Select(a => a.Description).ToList(),
                    ActionStatuses = activeActions.Select(a => a.Status.ToString()).ToList(),
                    LinkedUserStories = linkedStories
                };
            }).ToList();

            return new DashboardMatricesDto
            {
                TestPlanId = testPlanId,
                ProjectName = plan.ProjectName,
                Tasks = taskHeaders,
                ParticipantTaskMatrix = participantTaskRows,
                PriorityMatrix = priorityMatrix,
                MethodSummary = methodSummary,
                TraceabilityMatrix = traceabilityRows
            };
        }

        private static int ParseFrequencyScore(string? frequency)
        {
            if (string.IsNullOrWhiteSpace(frequency)) return 2;
            var f = frequency.Trim().ToLowerInvariant();

            // Fracción tipo "2/3" o "3 de 4"
            var fracMatch = Regex.Match(f, @"(\d+)\s*(?:/|de)\s*(\d+)");
            if (fracMatch.Success &&
                double.TryParse(fracMatch.Groups[1].Value, out var num) &&
                double.TryParse(fracMatch.Groups[2].Value, out var den) && den > 0)
            {
                var ratio = num / den;
                return ratio >= 0.66 ? 3 : ratio >= 0.34 ? 2 : 1;
            }

            // Porcentaje tipo "75%"
            var pctMatch = Regex.Match(f, @"(\d+)\s*%");
            if (pctMatch.Success && double.TryParse(pctMatch.Groups[1].Value, out var pct))
            {
                return pct >= 66 ? 3 : pct >= 34 ? 2 : 1;
            }

            if (f.Contains("alta") || f.Contains("siempre") || f.Contains("frecuente") || f.Contains("todos")) return 3;
            if (f.Contains("baja") || f.Contains("aislad") || f.Contains("raro") || f.Contains("único")) return 1;
            return 2;
        }

        private static List<(string id, string title, string origin)> ExtractBacklogStories(string? contentJson)
        {
            var result = new List<(string, string, string)>();
            if (string.IsNullOrWhiteSpace(contentJson)) return result;

            try
            {
                using var doc = JsonDocument.Parse(contentJson);
                if (doc.RootElement.TryGetProperty("userStories", out var stories) && stories.ValueKind == JsonValueKind.Array)
                {
                    foreach (var s in stories.EnumerateArray())
                    {
                        var id = s.TryGetProperty("id", out var idP) ? idP.GetString() ?? "" : "";
                        var title = s.TryGetProperty("title", out var tP) ? tP.GetString() ?? "" : "";
                        var origin = s.TryGetProperty("origen_hallazgo", out var oP) ? oP.GetString() ?? "" : "";
                        result.Add((id, title, origin));
                    }
                }
            }
            catch
            {
                // Ignorar JSON mal formado
            }
            return result;
        }
    }
}
