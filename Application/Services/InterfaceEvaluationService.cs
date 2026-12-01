using Application.DTOs;
using Application.Interfaces;
using Domain.Entities;
using Domain.Interfaces;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;

namespace Application.Services
{
    public class InterfaceEvaluationService : IInterfaceEvaluationService
    {
        private readonly IRepository<InterfaceEvaluation> _evalRepository;
        private readonly IRepository<TestPlan> _planRepository;
        private static readonly HttpClient _httpClient = new HttpClient { Timeout = TimeSpan.FromSeconds(90) };

        public InterfaceEvaluationService(
            IRepository<InterfaceEvaluation> evalRepository,
            IRepository<TestPlan> planRepository)
        {
            _evalRepository = evalRepository;
            _planRepository = planRepository;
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

            var apiKey = Environment.GetEnvironmentVariable("GEMINI_API_KEY")?.Trim().Trim('"').Trim('\'');
            if (string.IsNullOrWhiteSpace(apiKey) || apiKey.Contains("TU_API_KEY"))
            {
                return BuildFallbackAnalysis(plan, dto);
            }

            try
            {
                var tasksText = plan.Tasks != null && plan.Tasks.Any()
                    ? string.Join("\n", plan.Tasks.OrderBy(t => t.TaskNumber).Select(t => $"- Tarea #{t.TaskNumber}: {t.Scenario} (Resultado esperado: {t.ExpectedResult})"))
                    : "No hay tareas registradas todavía.";

                var htmlSnippet = string.IsNullOrWhiteSpace(dto.OriginalHtml)
                    ? "(No se proporcionó código HTML)"
                    : dto.OriginalHtml.Length > 12000 ? dto.OriginalHtml.Substring(0, 12000) : dto.OriginalHtml;

                var prompt = $@"Eres un evaluador experto en Interacción Humano-Computador (IHC), Diseño Centrado en el Usuario (DCU), Heurísticas de Jakob Nielsen, Leyes de Gestalt y Accesibilidad WCAG 2.1 AA.

Evalúa la interfaz del siguiente proyecto de software:
- Proyecto: {plan.ProjectName}
- Producto: {plan.Product}
- Módulo evaluado: {plan.EvaluatedModule}
- Objetivo: {plan.Objective}
- Perfil de usuario: {plan.UserProfile}
- URL de referencia: {dto.TargetUrl}
- Notas / Descripción de la interfaz: {dto.InterfaceNotes}
- Tareas del plan de pruebas:
{tasksText}
- Código HTML/CSS proporcionado (si existe):
{htmlSnippet}

Si se adjunta una captura de pantalla, inspecciona visualmente el contraste, jerarquía, alineación, agrupación, estados visibles, formularios, navegación y posibles barreras.

Devuelve ESTRICTAMENTE un JSON válido (sin texto fuera del JSON) con esta estructura exacta:
{{
  ""summary"": ""Resumen ejecutivo del estado actual de usabilidad y principales prioridades de mejora (2-3 frases)."",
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
      ""description"": ""Descripción concreta del hallazgo detectado"",
      ""severity"": ""Critical"",
      ""priority"": ""High"",
      ""category"": ""Heurísticas de Nielsen"",
      ""tool"": ""Observación manual"",
      ""frequency"": ""Evaluación experta"",
      ""recommendation"": ""Mejora específica y accionable""
    }}
  ]
}}

Reglas:
- score en heuristics y gestalt usa la escala de severidad de Nielsen: 0 = Sin problema, 1 = Cosmético, 2 = Menor, 3 = Mayor, 4 = Catastrófico.
- compliant = true cuando score <= 1, false cuando score >= 2.
- suggestedFindings debe contener entre 4 y 6 hallazgos clave combinando Heurísticas de Nielsen, Leyes de Gestalt y Accesibilidad WCAG (tool puede ser 'WAVE', 'Lighthouse', 'Stark' o 'Observación manual'; severity en 'Critical'|'High'|'Medium'|'Low'; priority en 'High'|'Medium'|'Low').";

                var parts = new List<object> { new { text = prompt } };

                if (!string.IsNullOrWhiteSpace(dto.ScreenshotBase64))
                {
                    var (mime, rawB64) = ParseDataUrl(dto.ScreenshotBase64, dto.ScreenshotMimeType);
                    if (!string.IsNullOrWhiteSpace(rawB64))
                    {
                        parts.Add(new
                        {
                            inline_data = new
                            {
                                mime_type = mime,
                                data = rawB64
                            }
                        });
                    }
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

                var model = GetGeminiModel();
                var url = $"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={apiKey}";
                var httpContent = new StringContent(JsonSerializer.Serialize(requestBody), Encoding.UTF8, "application/json");

                var response = await _httpClient.PostAsync(url, httpContent);
                response.EnsureSuccessStatusCode();

                var responseBody = await response.Content.ReadAsStringAsync();
                var jsonDoc = JsonDocument.Parse(responseBody);
                var rawText = jsonDoc.RootElement
                    .GetProperty("candidates")[0]
                    .GetProperty("content")
                    .GetProperty("parts")[0]
                    .GetProperty("text")
                    .GetString();

                if (string.IsNullOrWhiteSpace(rawText))
                    return BuildFallbackAnalysis(plan, dto);

                rawText = CleanJsonString(rawText);
                using var parsed = JsonDocument.Parse(rawText);
                var root = parsed.RootElement;

                var summary = root.TryGetProperty("summary", out var sProp) ? sProp.GetString() ?? "" : "";
                var heuristicsJson = root.TryGetProperty("heuristics", out var hProp) ? hProp.GetRawText() : "[]";
                var gestaltJson = root.TryGetProperty("gestalt", out var gProp) ? gProp.GetRawText() : "[]";
                var findingsJson = root.TryGetProperty("suggestedFindings", out var fProp) ? fProp.GetRawText() : "[]";

                return new AiInterfaceAnalysisResponseDto
                {
                    Summary = summary,
                    HeuristicsJson = heuristicsJson,
                    GestaltJson = gestaltJson,
                    SuggestedFindingsJson = findingsJson,
                    GenerationMode = $"Gemini AI ({model})"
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
                new { description = $"Falta de prevención y diagnóstico claro de errores en {plan.EvaluatedModule} (H5/H9).", severity = "High", priority = "High", category = "Heurísticas de Nielsen", tool = "Observación manual", frequency = "Evaluación experta", recommendation = "Implementar validación inline con mensajes accionables y estado visual claro en cada campo." },
                new { description = "Contraste visual y jerarquía figura-fondo mejorables en botones y textos secundarios (Gestalt / WCAG AA).", severity = "High", priority = "High", category = "Accesibilidad", tool = "Stark", frequency = "Evaluación experta", recommendation = "Ajustar paleta de colores para cumplir contraste mínimo 4.5:1 y destacar la acción principal." },
                new { description = "Agrupación inconsistente de controles y falta de regiones comunes claras (Proximidad / Región Común).", severity = "Medium", priority = "Medium", category = "Leyes de Gestalt", tool = "Observación manual", frequency = "Evaluación experta", recommendation = "Reorganizar el layout en secciones con tarjetas, espaciado uniforme y jerarquía visual clara." },
                new { description = "Retroalimentación del sistema insuficiente durante estados de carga y confirmación (H1).", severity = "Medium", priority = "Medium", category = "Heurísticas de Nielsen", tool = "Lighthouse", frequency = "Evaluación experta", recommendation = "Incorporar estados de carga, notificaciones aria-live y confirmación visible tras cada acción." }
            };

            return new AiInterfaceAnalysisResponseDto
            {
                Summary = $"Evaluación heurística y Gestalt generada para {plan.ProjectName} ({plan.EvaluatedModule}). Se identificaron oportunidades clave en prevención/diagnóstico de errores (H5/H9), visibilidad de estado (H1), contraste WCAG (Figura-Fondo) y agrupación por Proximidad/Región Común.",
                HeuristicsJson = JsonSerializer.Serialize(heuristics),
                GestaltJson = JsonSerializer.Serialize(gestalt),
                SuggestedFindingsJson = JsonSerializer.Serialize(findings),
                GenerationMode = "Motor Heurístico Local (Fallback)"
            };
        }

        private static (string mime, string rawBase64) ParseDataUrl(string dataUrl, string fallbackMime)
        {
            if (string.IsNullOrWhiteSpace(dataUrl)) return ("image/png", "");
            var trimmed = dataUrl.Trim();
            if (trimmed.StartsWith("data:", StringComparison.OrdinalIgnoreCase))
            {
                var commaIdx = trimmed.IndexOf(',');
                if (commaIdx > 0)
                {
                    var header = trimmed.Substring(5, commaIdx - 5);
                    var semiIdx = header.IndexOf(';');
                    var mime = semiIdx > 0 ? header.Substring(0, semiIdx) : header;
                    var raw = trimmed.Substring(commaIdx + 1);
                    return (string.IsNullOrWhiteSpace(mime) ? "image/png" : mime, raw);
                }
            }
            return (string.IsNullOrWhiteSpace(fallbackMime) ? "image/png" : fallbackMime, trimmed);
        }

        private static string CleanJsonString(string raw)
        {
            raw = raw.Trim();
            if (raw.StartsWith("```"))
            {
                int index = raw.IndexOf('\n');
                raw = index != -1 ? raw.Substring(index + 1) : raw.Substring(3);
                if (raw.EndsWith("```"))
                    raw = raw.Substring(0, raw.Length - 3);
            }
            return raw.Trim();
        }

        private static string GetGeminiModel()
        {
            var model = Environment.GetEnvironmentVariable("GEMINI_MODEL")?.Trim().Trim('"').Trim('\'');
            return string.IsNullOrWhiteSpace(model) ? "gemini-2.5-flash" : model;
        }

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
