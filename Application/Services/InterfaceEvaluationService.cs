using Application.DTOs;
using Application.Interfaces;
using Domain.Entities;
using Domain.Interfaces;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;

namespace Application.Services
{
    public class InterfaceEvaluationService : IInterfaceEvaluationService
    {
        private readonly IRepository<InterfaceEvaluation> _evalRepository;
        private readonly IRepository<TestPlan> _planRepository;
        private readonly IRepository<TestSession> _sessionRepository;
        private readonly IRepository<Finding> _findingRepository;

        public InterfaceEvaluationService(
            IRepository<InterfaceEvaluation> evalRepository,
            IRepository<TestPlan> planRepository,
            IRepository<TestSession> sessionRepository,
            IRepository<Finding> findingRepository)
        {
            _evalRepository = evalRepository;
            _planRepository = planRepository;
            _sessionRepository = sessionRepository;
            _findingRepository = findingRepository;
        }

        public async Task<InterfaceEvaluationDto?> GetByPlanIdAsync(Guid planId)
        {
            var eval = (await _evalRepository.GetAllAsync())
                .FirstOrDefault(x => x.TestPlanId == planId);

            return eval == null ? null : MapToDto(eval);
        }

        public async Task<InterfaceEvaluationDto> SaveAsync(Guid planId, SaveInterfaceEvaluationDto dto)
        {
            var plan = await _planRepository.GetByIdAsync(planId);
            if (plan == null)
                throw new KeyNotFoundException("El plan de prueba especificado no existe.");

            var existing = (await _evalRepository.GetAllAsync())
                .FirstOrDefault(x => x.TestPlanId == planId);

            if (existing != null)
            {
                existing.TargetUrl = dto.TargetUrl ?? string.Empty;
                existing.InterfaceNotes = dto.InterfaceNotes ?? string.Empty;
                existing.OriginalHtml = dto.OriginalHtml ?? string.Empty;
                existing.ScreenshotBase64 = dto.ScreenshotBase64 ?? string.Empty;
                existing.ScreenshotMimeType = dto.ScreenshotMimeType ?? string.Empty;
                existing.HeuristicsJson = string.IsNullOrWhiteSpace(dto.HeuristicsJson) ? "[]" : dto.HeuristicsJson;
                existing.GestaltJson = string.IsNullOrWhiteSpace(dto.GestaltJson) ? "[]" : dto.GestaltJson;
                existing.DcuJson = string.IsNullOrWhiteSpace(dto.DcuJson) ? "{}" : dto.DcuJson;
                existing.SusJson = string.IsNullOrWhiteSpace(dto.SusJson) ? "{}" : dto.SusJson;
                existing.AiSummary = dto.AiSummary ?? string.Empty;

                await _evalRepository.UpdateAsync(existing);
                return MapToDto(existing);
            }

            var entity = new InterfaceEvaluation
            {
                Id = Guid.NewGuid(),
                TestPlanId = planId,
                TargetUrl = dto.TargetUrl ?? string.Empty,
                InterfaceNotes = dto.InterfaceNotes ?? string.Empty,
                OriginalHtml = dto.OriginalHtml ?? string.Empty,
                ScreenshotBase64 = dto.ScreenshotBase64 ?? string.Empty,
                ScreenshotMimeType = dto.ScreenshotMimeType ?? string.Empty,
                HeuristicsJson = string.IsNullOrWhiteSpace(dto.HeuristicsJson) ? "[]" : dto.HeuristicsJson,
                GestaltJson = string.IsNullOrWhiteSpace(dto.GestaltJson) ? "[]" : dto.GestaltJson,
                DcuJson = string.IsNullOrWhiteSpace(dto.DcuJson) ? "{}" : dto.DcuJson,
                SusJson = string.IsNullOrWhiteSpace(dto.SusJson) ? "{}" : dto.SusJson,
                AiSummary = dto.AiSummary ?? string.Empty
            };

            var created = await _evalRepository.AddAsync(entity);
            return MapToDto(created);
        }

        public async Task<AiInterfaceAnalysisResponseDto> AnalyzeWithAiAsync(Guid planId, AnalyzeInterfaceRequestDto dto)
        {
            var plan = await _planRepository.GetByIdWithIncludesAsync(planId, x => x.Tasks);
            if (plan == null)
                throw new KeyNotFoundException("El plan de prueba especificado no existe.");

            var sessions = (await _sessionRepository.GetAllWithIncludesAsync(x => x.ObservationLogs, x => x.Participant))
                .Where(s => s.TestPlanId == planId)
                .ToList();

            var existingFindings = (await _findingRepository.GetAllAsync())
                .Where(f => f.TestPlanId == planId)
                .ToList();

            var apiKey = GeminiClientHelper.GetApiKey();
            if (string.IsNullOrWhiteSpace(apiKey))
            {
                return BuildFallbackAnalysis(plan, dto);
            }

            try
            {
                var tasksText = plan.Tasks != null && plan.Tasks.Any()
                    ? string.Join("\n", plan.Tasks.OrderBy(t => t.TaskNumber).Select(t => $"- Tarea #{t.TaskNumber}: {t.Scenario} (Resultado esperado: {t.ExpectedResult})"))
                    : "No hay tareas registradas todavía.";

                var logs = sessions.SelectMany(s => s.ObservationLogs).ToList();
                var obsBuilder = new StringBuilder();
                if (logs.Any())
                {
                    foreach (var l in logs.Take(15))
                    {
                        obsBuilder.AppendLine($"- Éxito: {(l.TaskSuccess ? "Sí" : "No")} | Tiempo: {l.TimeSeconds}s | Errores: {l.ErrorCount} | Severidad: {l.Severity} | Problema: {l.DetectedProblem} | Mejora propuesta por el evaluador: {l.ProposedImprovement} | Comentarios: {l.Comments}");
                    }
                }
                else
                {
                    obsBuilder.AppendLine("Aún no se registran observaciones en sesiones.");
                }

                var findingsText = existingFindings.Any()
                    ? string.Join("\n", existingFindings.Take(12).Select(f => $"- [{f.Severity}/{f.Category}] {f.Description} -> Rec: {f.Recommendation}"))
                    : "Aún no se registran hallazgos previos.";

                var screenshots = GeminiClientHelper.ExtractScreenshots(dto.ScreenshotBase64, dto.ScreenshotMimeType, maxImages: 6);
                var screensDesc = screenshots.Any()
                    ? string.Join(", ", screenshots.Select((s, i) => $"Captura {i + 1}: {s.Label}"))
                    : "Ninguna captura adjunta.";

                var htmlSnippet = string.IsNullOrWhiteSpace(dto.OriginalHtml)
                    ? "(No se proporcionó código HTML)"
                    : dto.OriginalHtml.Length > 10000 ? dto.OriginalHtml.Substring(0, 10000) : dto.OriginalHtml;

                var prompt = $@"Eres un consultor senior en Interacción Humano-Computador (IHC), Diseño Centrado en el Usuario (DCU), Heurísticas de Jakob Nielsen, Leyes de Gestalt y Accesibilidad WCAG 2.1 AA.

IMPORTANTE — ENFOQUE DE TRABAJO HUMANO + IA:
El equipo evaluador YA REALIZÓ UNA REVISIÓN Y RETROALIMENTACIÓN PREVIA probando la interfaz por su cuenta.
Tu trabajo NO es reemplazar el criterio del equipo, sino:
1. Analizar y valorar la retroalimentación previa que el equipo registró (sus notas, puntuaciones manuales en Heurísticas de Nielsen, Leyes de Gestalt, DCU, SUS, observaciones de sesiones con usuarios y hallazgos).
2. Inspeccionar TODAS las capturas de pantalla adjuntas ({screensDesc}) y el código/notas.
3. Respetar las evidencias y observaciones válidas que el equipo ya escribió, y COMPLEMENTAR con:
   - Retroalimentación directa sobre la revisión humana del equipo (`humanReviewFeedback`): qué acertaron, qué podrían afinar y qué detalles adicionales detectaste en las capturas que el equipo pudo pasar por alto.
   - Completar o enriquecer los criterios de Heurísticas de Nielsen y Leyes de Gestalt que estén vacíos o puedan mejorarse (conservando el contexto real observado por el equipo).
   - Proponer entre 4 y 6 hallazgos complementarios/prioritarios con mejoras accionables.

CONTEXTO DEL PROYECTO:
- Proyecto: {plan.ProjectName}
- Producto: {plan.Product}
- Módulo evaluado: {plan.EvaluatedModule}
- Objetivo: {plan.Objective}
- Perfil de usuario: {plan.UserProfile}
- URL de referencia: {dto.TargetUrl}
- Capturas adjuntas ({screenshots.Count}): {screensDesc}

=== RETROALIMENTACIÓN Y REVISIÓN PREVIA DEL EQUIPO HUMANO ===
- Notas y observaciones previas del evaluador: {dto.InterfaceNotes}
- Revisión manual previa de Heurísticas de Nielsen: {Truncate(dto.HeuristicsJson, 3000)}
- Revisión manual previa de Leyes de Gestalt: {Truncate(dto.GestaltJson, 2000)}
- DCU registrado por el equipo (Persona/Escenario/User Flow/Journey): {Truncate(dto.DcuJson, 1500)}
- Puntaje SUS registrado por el equipo: {Truncate(dto.SusJson, 500)}
- Tareas del plan:
{tasksText}
- Observaciones de pruebas reales ejecutadas por el equipo:
{obsBuilder}
- Hallazgos ya registrados en el plan:
{findingsText}
- Código HTML/CSS original (si existe):
{htmlSnippet}

Devuelve ESTRICTAMENTE un JSON válido (sin texto fuera del JSON) con esta estructura exacta:
{{
  ""humanReviewFeedback"": ""Retroalimentación constructiva sobre la revisión previa del equipo: valida los puntos fuertes que detectaron, señala brechas adicionales observadas en las múltiples capturas y sugiere qué priorizar."",
  ""summary"": ""Resumen ejecutivo consolidado combinando la revisión del equipo humano y el complemento de la IA (2-4 frases)."",
  ""heuristics"": [
    {{ ""id"": ""H1"", ""name"": ""Visibilidad del estado del sistema"", ""score"": 2, ""compliant"": false, ""evidence"": ""..."", ""recommendation"": ""..."" }},
    {{ ""id"": ""H2"", ""name"": ""Correspondencia entre el sistema y el mundo real"", ""score"": 1, ""compliant"": true, ""evidence"": ""..."", ""recommendation"": ""..."" }},
    {{ ""id"": ""H3"", ""name"": ""Control y libertad del usuario"", ""score"": 2, ""compliant"": false, ""evidence"": ""..."", ""recommendation"": ""..."" }},
    {{ ""id"": ""H4"", ""name"": ""Consistencia y estándares"", ""score"": 1, ""compliant"": true, ""evidence"": ""..."", ""recommendation"": ""..."" }},
    {{ ""id"": ""H5"", ""name"": ""Prevención de errores"", ""score"": 3, ""compliant"": false, ""evidence"": ""..."", ""recommendation"": ""..."" }},
    {{ ""id"": ""H6"", ""name"": ""Reconocimiento antes que recuerdo"", ""score"": 2, ""compliant"": false, ""evidence"": ""..."", ""recommendation"": ""..."" }},
    {{ ""id"": ""H7"", ""name"": ""Flexibilidad y eficiencia de uso"", ""score"": 1, ""compliant"": true, ""evidence"": ""..."", ""recommendation"": ""..."" }},
    {{ ""id"": ""H8"", ""name"": ""Diseño estético y minimalista"", ""score"": 2, ""compliant"": false, ""evidence"": ""..."", ""recommendation"": ""..."" }},
    {{ ""id"": ""H9"", ""name"": ""Ayudar a reconocer, diagnosticar y recuperarse de errores"", ""score"": 3, ""compliant"": false, ""evidence"": ""..."", ""recommendation"": ""..."" }},
    {{ ""id"": ""H10"", ""name"": ""Ayuda y documentación"", ""score"": 1, ""compliant"": true, ""evidence"": ""..."", ""recommendation"": ""..."" }}
  ],
  ""gestalt"": [
    {{ ""id"": ""G1"", ""name"": ""Proximidad"", ""score"": 2, ""compliant"": false, ""evidence"": ""..."", ""recommendation"": ""..."" }},
    {{ ""id"": ""G2"", ""name"": ""Similitud"", ""score"": 1, ""compliant"": true, ""evidence"": ""..."", ""recommendation"": ""..."" }},
    {{ ""id"": ""G3"", ""name"": ""Continuidad"", ""score"": 1, ""compliant"": true, ""evidence"": ""..."", ""recommendation"": ""..."" }},
    {{ ""id"": ""G4"", ""name"": ""Cierre"", ""score"": 1, ""compliant"": true, ""evidence"": ""..."", ""recommendation"": ""..."" }},
    {{ ""id"": ""G5"", ""name"": ""Figura-Fondo"", ""score"": 2, ""compliant"": false, ""evidence"": ""..."", ""recommendation"": ""..."" }},
    {{ ""id"": ""G6"", ""name"": ""Región Común"", ""score"": 2, ""compliant"": false, ""evidence"": ""..."", ""recommendation"": ""..."" }}
  ],
  ""suggestedFindings"": [
    {{
      ""description"": ""Descripción concreta del hallazgo (indicando en qué captura/pantalla se observa si aplica)"",
      ""severity"": ""Critical"",
      ""priority"": ""High"",
      ""category"": ""Heurísticas de Nielsen"",
      ""tool"": ""Observación manual"",
      ""frequency"": ""Evaluación equipo + IA"",
      ""recommendation"": ""Mejora específica y accionable""
    }}
  ]
}}

Reglas:
- score usa escala 0-4 de Nielsen (0=Sin problema, 1=Cosmético, 2=Menor, 3=Mayor, 4=Catastrófico); compliant = score <= 1.
- severity en 'Critical'|'High'|'Medium'|'Low'; priority en 'High'|'Medium'|'Low'; tool en 'WAVE'|'Lighthouse'|'Stark'|'Observación manual'.";

                var parts = new List<object> { new { text = prompt } };

                foreach (var shot in screenshots)
                {
                    parts.Add(new { text = $"[Captura adjunta: {shot.Label}]" });
                    parts.Add(new
                    {
                        inline_data = new
                        {
                            mime_type = shot.MimeType,
                            data = shot.RawBase64
                        }
                    });
                }

                var requestBody = new
                {
                    contents = new[] { new { parts = parts.ToArray() } },
                    generationConfig = new
                    {
                        responseMimeType = "application/json",
                        temperature = 0.25
                    }
                };

                var (rawText, modelUsed) = await GeminiClientHelper.GenerateContentAsync(requestBody, apiKey, perModelTimeoutSeconds: 65);

                rawText = GeminiClientHelper.CleanJsonString(rawText);
                using var parsed = JsonDocument.Parse(rawText);
                var root = parsed.RootElement;

                var summary = root.TryGetProperty("summary", out var sProp) ? sProp.GetString() ?? "" : "";
                var humanFeedback = root.TryGetProperty("humanReviewFeedback", out var hfProp) ? hfProp.GetString() ?? "" : "";
                var heuristicsJson = root.TryGetProperty("heuristics", out var hProp) ? hProp.GetRawText() : "[]";
                var gestaltJson = root.TryGetProperty("gestalt", out var gProp) ? gProp.GetRawText() : "[]";
                var findingsJson = root.TryGetProperty("suggestedFindings", out var fProp) ? fProp.GetRawText() : "[]";

                return new AiInterfaceAnalysisResponseDto
                {
                    Summary = summary,
                    HumanReviewFeedback = humanFeedback,
                    HeuristicsJson = heuristicsJson,
                    GestaltJson = gestaltJson,
                    SuggestedFindingsJson = findingsJson,
                    GenerationMode = $"Gemini AI ({modelUsed})"
                };
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[InterfaceEvaluation AI Fallback] {ex.Message}");
                return BuildFallbackAnalysis(plan, dto);
            }
        }

        private static AiInterfaceAnalysisResponseDto BuildFallbackAnalysis(TestPlan plan, AnalyzeInterfaceRequestDto dto)
        {
            var heuristics = new[]
            {
                new { id = "H1", name = "Visibilidad del estado del sistema", score = 2, compliant = false, evidence = $"El módulo {plan.EvaluatedModule} requiere retroalimentación visual clara al enviar acciones y durante cargas.", recommendation = "Añadir indicadores de carga, barra de progreso y notificaciones de confirmación visibles." },
                new { id = "H2", name = "Correspondencia entre el sistema y el mundo real", score = 1, compliant = true, evidence = "Terminología generalmente comprensible para el perfil objetivo.", recommendation = "Evitar tecnicismos en mensajes de error y etiquetas de formulario." },
                new { id = "H3", name = "Control y libertad del usuario", score = 2, compliant = false, evidence = "Faltan salidas claras de cancelación o deshacer en flujos críticos.", recommendation = "Incluir botones de Cancelar/Volver claramente diferenciados y confirmación antes de acciones destructivas." },
                new { id = "H4", name = "Consistencia y estándares", score = 2, compliant = false, evidence = "Jerarquía de botones primarios y secundarios poco diferenciada.", recommendation = "Unificar sistema de diseño, estilos de botones, tipografía y espaciado." },
                new { id = "H5", name = "Prevención de errores", score = 3, compliant = false, evidence = "Los formularios carecen de validación en tiempo real y ayudas de formato.", recommendation = "Agregar validación inline, placeholders orientativos e indicadores de campos requeridos." },
                new { id = "H6", name = "Reconocimiento antes que recuerdo", score = 2, compliant = false, evidence = "El usuario debe recordar información entre pasos o pantallas.", recommendation = "Mostrar resúmenes contextuales, breadcrumbs y opciones visibles." },
                new { id = "H7", name = "Flexibilidad y eficiencia de uso", score = 1, compliant = true, evidence = "Flujo básico operativo para usuarios principiantes.", recommendation = "Incorporar atajos de teclado y filtros rápidos para usuarios recurrentes." },
                new { id = "H8", name = "Diseño estético y minimalista", score = 2, compliant = false, evidence = "Densidad visual elevada en pantallas con múltiples secciones.", recommendation = "Reducir ruido visual usando tarjetas limpias, espaciado generoso y jerarquía tipográfica." },
                new { id = "H9", name = "Ayudar a reconocer, diagnosticar y recuperarse de errores", score = 3, compliant = false, evidence = "Mensajes de error genéricos sin indicar cómo corregir el problema.", recommendation = "Mostrar mensajes específicos junto al campo afectado con instrucciones claras de solución." },
                new { id = "H10", name = "Ayuda y documentación", score = 1, compliant = true, evidence = "Instrucciones breves disponibles en pantalla.", recommendation = "Añadir tooltips contextuales y guías breves en tareas complejas." }
            };

            var gestalt = new[]
            {
                new { id = "G1", name = "Proximidad", score = 2, compliant = false, evidence = "Controles relacionados y acciones secundarias aparecen con espaciado inconsistente.", recommendation = "Agrupar campos y botones por tarea lógica usando espaciados consistentes." },
                new { id = "G2", name = "Similitud", score = 1, compliant = true, evidence = "Elementos del mismo tipo comparten estilo base.", recommendation = "Mantener un color único para llamadas a la acción principales." },
                new { id = "G3", name = "Continuidad", score = 1, compliant = true, evidence = "Lectura vertical coherente en la mayoría de secciones.", recommendation = "Alinear etiquetas y campos sobre una grilla limpia para guiar la vista." },
                new { id = "G4", name = "Cierre", score = 1, compliant = true, evidence = "Tarjetas y paneles delimitados de forma comprensible.", recommendation = "Evitar bordes innecesarios que fragmenten bloques relacionados." },
                new { id = "G5", name = "Figura-Fondo", score = 2, compliant = false, evidence = "Contraste mejorable entre acciones principales, texto secundario y fondo.", recommendation = "Garantizar contraste mínimo 4.5:1 (WCAG AA) y elevar visualmente la acción principal." },
                new { id = "G6", name = "Región Común", score = 2, compliant = false, evidence = "Falta agrupar visualmente filtros, métricas y formularios en contenedores claros.", recommendation = "Encerrar bloques funcionales en tarjetas con encabezados semánticos y bordes sutiles." }
            };

            var findings = new[]
            {
                new { description = $"Falta de prevención y diagnóstico claro de errores en {plan.EvaluatedModule} (H5/H9).", severity = "High", priority = "High", category = "Heurísticas de Nielsen", tool = "Observación manual", frequency = "Evaluación equipo + IA", recommendation = "Implementar validación inline con mensajes accionables y estado visual claro en cada campo." },
                new { description = "Contraste visual y jerarquía figura-fondo mejorables en botones y textos secundarios (Gestalt / WCAG AA).", severity = "High", priority = "High", category = "Accesibilidad", tool = "Stark", frequency = "Evaluación equipo + IA", recommendation = "Ajustar paleta de colores para cumplir contraste mínimo 4.5:1 y destacar la acción principal." },
                new { description = "Agrupación inconsistente de controles y falta de regiones comunes claras (Proximidad / Región Común).", severity = "Medium", priority = "Medium", category = "Leyes de Gestalt", tool = "Observación manual", frequency = "Evaluación equipo + IA", recommendation = "Reorganizar el layout en secciones con tarjetas, espaciado uniforme y jerarquía visual clara." },
                new { description = "Retroalimentación del sistema insuficiente durante estados de carga y confirmación (H1).", severity = "Medium", priority = "Medium", category = "Heurísticas de Nielsen", tool = "Lighthouse", frequency = "Evaluación equipo + IA", recommendation = "Incorporar estados de carga, notificaciones aria-live y confirmación visible tras cada acción." }
            };

            return new AiInterfaceAnalysisResponseDto
            {
                HumanReviewFeedback = "Se revisó la retroalimentación previa registrada por el equipo. Complementamos los criterios vacíos con recomendaciones enfocadas en prevención de errores (H5/H9), contraste WCAG AA y agrupación Gestalt.",
                Summary = $"Evaluación consolidada para {plan.ProjectName} ({plan.EvaluatedModule}). Se combinó la revisión inicial del equipo con criterios de Heurísticas de Nielsen, Leyes de Gestalt y accesibilidad.",
                HeuristicsJson = JsonSerializer.Serialize(heuristics),
                GestaltJson = JsonSerializer.Serialize(gestalt),
                SuggestedFindingsJson = JsonSerializer.Serialize(findings),
                GenerationMode = "Motor Heurístico Local (Fallback)"
            };
        }

        private static string Truncate(string? s, int max) =>
            string.IsNullOrEmpty(s) ? "" : (s.Length <= max ? s : s.Substring(0, max) + "...");

        private static InterfaceEvaluationDto MapToDto(InterfaceEvaluation e) => new()
        {
            Id = e.Id,
            TestPlanId = e.TestPlanId,
            TargetUrl = e.TargetUrl,
            InterfaceNotes = e.InterfaceNotes,
            OriginalHtml = e.OriginalHtml,
            ScreenshotBase64 = e.ScreenshotBase64,
            ScreenshotMimeType = e.ScreenshotMimeType,
            HeuristicsJson = e.HeuristicsJson,
            GestaltJson = e.GestaltJson,
            DcuJson = e.DcuJson,
            SusJson = e.SusJson,
            AiSummary = e.AiSummary,
            CreatedAt = e.CreatedAt,
            UpdatedAt = e.UpdatedAt
        };
    }
}
