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
    public class PrototypeService : IPrototypeService
    {
        private readonly IRepository<GeneratedPrototype> _prototypeRepository;
        private readonly IRepository<TestPlan> _planRepository;
        private readonly IRepository<TestSession> _sessionRepository;
        private readonly IRepository<Finding> _findingRepository;
        private readonly IRepository<InterfaceEvaluation> _evalRepository;
        private static readonly HttpClient _httpClient = new HttpClient { Timeout = TimeSpan.FromSeconds(120) };

        public PrototypeService(
            IRepository<GeneratedPrototype> prototypeRepository,
            IRepository<TestPlan> planRepository,
            IRepository<TestSession> sessionRepository,
            IRepository<Finding> findingRepository,
            IRepository<InterfaceEvaluation> evalRepository)
        {
            _prototypeRepository = prototypeRepository;
            _planRepository = planRepository;
            _sessionRepository = sessionRepository;
            _findingRepository = findingRepository;
            _evalRepository = evalRepository;
        }

        public async Task<IEnumerable<GeneratedPrototypeDto>> GetByPlanIdAsync(Guid planId)
        {
            var items = (await _prototypeRepository.GetAllAsync())
                .Where(x => x.TestPlanId == planId)
                .OrderByDescending(x => x.Version)
                .ThenByDescending(x => x.CreatedAt)
                .Select(MapToDto)
                .ToList();

            return items;
        }

        public async Task<GeneratedPrototypeDto> GenerateAsync(GeneratePrototypeRequestDto dto)
        {
            var plan = await _planRepository.GetByIdWithIncludesAsync(dto.TestPlanId, x => x.Tasks);
            if (plan == null)
                throw new KeyNotFoundException("El plan de prueba especificado no existe.");

            var sessions = (await _sessionRepository.GetAllWithIncludesAsync(x => x.ObservationLogs, x => x.Participant))
                .Where(x => x.TestPlanId == dto.TestPlanId)
                .ToList();

            var findings = (await _findingRepository.GetAllWithIncludesAsync(x => x.ImprovementActions))
                .Where(x => x.TestPlanId == dto.TestPlanId)
                .ToList();

            var evaluation = (await _evalRepository.GetAllAsync())
                .FirstOrDefault(x => x.TestPlanId == dto.TestPlanId);

            var existingVersions = (await _prototypeRepository.GetAllAsync())
                .Where(x => x.TestPlanId == dto.TestPlanId)
                .ToList();

            var nextVersion = existingVersions.Any() ? existingVersions.Max(x => x.Version) + 1 : 1;

            GeneratedPrototype? baseProto = null;
            if (dto.BasePrototypeId.HasValue)
            {
                baseProto = existingVersions.FirstOrDefault(x => x.Id == dto.BasePrototypeId.Value);
            }

            var apiKey = Environment.GetEnvironmentVariable("GEMINI_API_KEY")?.Trim().Trim('"').Trim('\'');

            string title;
            string htmlCode;
            string changesJson;
            string mode;

            if (!string.IsNullOrWhiteSpace(apiKey) && !apiKey.Contains("TU_API_KEY"))
            {
                try
                {
                    (title, htmlCode, changesJson, mode) = await GenerateWithGeminiAsync(
                        plan, sessions, findings, evaluation, baseProto, dto.CustomInstructions, apiKey);
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"[PrototypeService AI Fallback] {ex.Message}");
                    (title, htmlCode, changesJson, mode) = GenerateFallbackPrototype(plan, sessions, findings, evaluation, dto.CustomInstructions);
                }
            }
            else
            {
                (title, htmlCode, changesJson, mode) = GenerateFallbackPrototype(plan, sessions, findings, evaluation, dto.CustomInstructions);
            }

            var entity = new GeneratedPrototype
            {
                Id = Guid.NewGuid(),
                TestPlanId = dto.TestPlanId,
                Version = nextVersion,
                Title = string.IsNullOrWhiteSpace(title) ? $"Rediseño IHC v{nextVersion} — {plan.EvaluatedModule}" : title,
                PromptUsed = dto.CustomInstructions ?? "Generación integral basada en evaluación IHC, tareas, hallazgos y mejoras",
                HtmlCode = htmlCode,
                ChangesSummaryJson = changesJson,
                GenerationMode = mode
            };

            var created = await _prototypeRepository.AddAsync(entity);
            return MapToDto(created);
        }

        public async Task DeleteAsync(Guid id)
        {
            var existing = await _prototypeRepository.GetByIdAsync(id);
            if (existing == null)
                throw new KeyNotFoundException("Prototipo no encontrado.");

            await _prototypeRepository.DeleteAsync(id);
        }

        private async Task<(string title, string htmlCode, string changesJson, string mode)> GenerateWithGeminiAsync(
            TestPlan plan,
            List<TestSession> sessions,
            List<Finding> findings,
            InterfaceEvaluation? evaluation,
            GeneratedPrototype? baseProto,
            string? customInstructions,
            string apiKey)
        {
            var ctx = new StringBuilder();
            ctx.AppendLine($"Proyecto: {plan.ProjectName}");
            ctx.AppendLine($"Producto: {plan.Product}");
            ctx.AppendLine($"Módulo a rediseñar: {plan.EvaluatedModule}");
            ctx.AppendLine($"Objetivo: {plan.Objective}");
            ctx.AppendLine($"Perfil de usuario objetivo: {plan.UserProfile}");

            if (plan.Tasks != null && plan.Tasks.Any())
            {
                ctx.AppendLine("\n--- TAREAS DE USABILIDAD QUE DEBE SOPORTAR LA INTERFAZ ---");
                var logs = sessions.SelectMany(s => s.ObservationLogs).ToList();
                foreach (var t in plan.Tasks.OrderBy(x => x.TaskNumber))
                {
                    var taskLogs = logs.Where(l => l.TestTaskId == t.Id).ToList();
                    var rate = taskLogs.Any() ? Math.Round((double)taskLogs.Count(l => l.TaskSuccess) / taskLogs.Count * 100, 0) : -1;
                    var errors = taskLogs.Sum(l => l.ErrorCount);
                    ctx.AppendLine($"- Tarea #{t.TaskNumber}: {t.Scenario} | Esperado: {t.ExpectedResult} | Máx: {t.MaxTimeSeconds}s" +
                        (rate >= 0 ? $" | Tasa éxito actual: {rate}%, Errores: {errors}" : ""));
                    foreach (var prob in taskLogs.Where(l => !string.IsNullOrWhiteSpace(l.DetectedProblem) && l.DetectedProblem != "Ninguno").Take(3))
                    {
                        ctx.AppendLine($"  * Problema en sesión: {prob.DetectedProblem} -> Mejora sugerida: {prob.ProposedImprovement}");
                    }
                }
            }

            if (evaluation != null)
            {
                ctx.AppendLine("\n--- EVALUACIÓN POR MÉTODOS IHC ---");
                if (!string.IsNullOrWhiteSpace(evaluation.InterfaceNotes))
                    ctx.AppendLine($"Notas de la interfaz original: {evaluation.InterfaceNotes}");
                if (!string.IsNullOrWhiteSpace(evaluation.HeuristicsJson) && evaluation.HeuristicsJson != "[]")
                    ctx.AppendLine($"Heurísticas de Nielsen: {Truncate(evaluation.HeuristicsJson, 3000)}");
                if (!string.IsNullOrWhiteSpace(evaluation.GestaltJson) && evaluation.GestaltJson != "[]")
                    ctx.AppendLine($"Leyes de Gestalt: {Truncate(evaluation.GestaltJson, 2000)}");
                if (!string.IsNullOrWhiteSpace(evaluation.DcuJson) && evaluation.DcuJson != "{}")
                    ctx.AppendLine($"DCU (Persona/Flujo): {Truncate(evaluation.DcuJson, 1500)}");
                if (!string.IsNullOrWhiteSpace(evaluation.SusJson) && evaluation.SusJson != "{}")
                    ctx.AppendLine($"Puntaje SUS: {Truncate(evaluation.SusJson, 500)}");
                if (!string.IsNullOrWhiteSpace(evaluation.OriginalHtml))
                    ctx.AppendLine($"HTML Original (referencia a mejorar):\n{Truncate(evaluation.OriginalHtml, 4000)}");
            }

            if (findings.Any())
            {
                ctx.AppendLine("\n--- HALLAZGOS Y ACCIONES DE MEJORA QUE DEBES CORREGIR ---");
                foreach (var f in findings.OrderByDescending(x => x.Severity).Take(12))
                {
                    ctx.AppendLine($"- [{f.Severity} | {f.Category} | {f.Tool}] {f.Description}");
                    if (!string.IsNullOrWhiteSpace(f.Recommendation))
                        ctx.AppendLine($"  Recomendación: {f.Recommendation}");
                    if (f.ImprovementActions != null && f.ImprovementActions.Any())
                    {
                        foreach (var a in f.ImprovementActions)
                            ctx.AppendLine($"  Acción de mejora ({a.Priority}): {a.Description}");
                    }
                }
            }

            if (baseProto != null)
            {
                ctx.AppendLine("\n--- PROTOTIPO ANTERIOR A ITERAR ---");
                ctx.AppendLine(Truncate(baseProto.HtmlCode, 8000));
            }

            if (!string.IsNullOrWhiteSpace(customInstructions))
            {
                ctx.AppendLine($"\n--- INSTRUCCIONES ADICIONALES DEL EVALUADOR ---\n{customInstructions}");
            }

            var prompt = $@"Eres un Arquitecto UI/UX senior y especialista en Interacción Humano-Computador (IHC) y Accesibilidad WCAG 2.1 AA.
Tu tarea es CONSTRUIR UNA INTERFAZ WEB COMPLETA, MODERNA, INTERACTIVA Y FUNCIONAL (un único documento HTML5 con CSS y JavaScript embebidos, sin dependencias externas que puedan fallar) que REDISEÑE y RESUELVA los problemas de usabilidad, tareas, heurísticas de Nielsen, leyes de Gestalt y accesibilidad detectados en la siguiente evaluación.

DATOS DE LA EVALUACIÓN:
{ctx}

REQUISITOS DE LA INTERFAZ GENERADA:
1. Debe ser un documento HTML5 completo (`<!DOCTYPE html>...</html>`) con `<style>` y `<script>` embebidos, listo para renderizar en un `iframe`.
2. Debe ser interactiva de verdad: botones, formularios con validación en tiempo real, estados de carga/éxito, filtros, modales o pasos interactivos que permitan completar las tareas del plan de pruebas.
3. Debe aplicar explícitamente:
   - Heurísticas de Nielsen (visibilidad de estado, prevención de errores, mensajes claros de recuperación, control y libertad con botón deshacer/cancelar, diseño minimalista).
   - Leyes de Gestalt (proximidad, similitud, región común con tarjetas limpias, figura-fondo con alto contraste).
   - Accesibilidad WCAG 2.1 AA (contraste >= 4.5:1, foco visible `:focus-visible`, etiquetas `<label>`, `aria-live`, navegación por teclado, targets táctiles >= 44px).
4. Diseño visual pulido, moderno, limpio y responsive (escritorio, tablet y móvil) con tipografía del sistema (`Inter, system-ui, sans-serif`).
5. Todo en español y contextualizado al producto/módulo evaluado (NO hagas un dashboard genérico vacío; construye la interfaz real del producto/módulo evaluado).

Devuelve ESTRICTAMENTE un JSON válido con esta estructura exacta (sin markdown ni texto fuera del JSON):
{{
  ""title"": ""Título descriptivo del rediseño"",
  ""htmlCode"": ""<!DOCTYPE html><html lang='es'>...</html>"",
  ""changesSummary"": [
    {{
      ""title"": ""Nombre corto de la mejora aplicada"",
      ""problemAddressed"": ""Problema, hallazgo o tarea que fallaba"",
      ""methodOrHeuristic"": ""Ej. Nielsen H5 Prevención de errores / Gestalt Proximidad / WCAG 1.4.3 Contraste"",
      ""impact"": ""Cómo mejora la experiencia del usuario en la nueva interfaz""
    }}
  ]
}}";

            var parts = new List<object> { new { text = prompt } };

            if (evaluation != null && !string.IsNullOrWhiteSpace(evaluation.ScreenshotBase64))
            {
                var (mime, rawB64) = ParseDataUrl(evaluation.ScreenshotBase64, evaluation.ScreenshotMimeType);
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
                    temperature = 0.35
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
                throw new Exception("Respuesta vacía de Gemini.");

            rawText = CleanJsonString(rawText);
            using var parsed = JsonDocument.Parse(rawText);
            var root = parsed.RootElement;

            var title = root.TryGetProperty("title", out var tProp) ? tProp.GetString() ?? "" : "";
            var htmlCode = root.TryGetProperty("htmlCode", out var hProp) ? hProp.GetString() ?? "" : "";
            var changesJson = root.TryGetProperty("changesSummary", out var cProp) ? cProp.GetRawText() : "[]";

            if (string.IsNullOrWhiteSpace(htmlCode))
                throw new Exception("Gemini no devolvió htmlCode.");

            return (title, htmlCode, changesJson, $"Gemini AI ({model})");
        }

        private static (string title, string htmlCode, string changesJson, string mode) GenerateFallbackPrototype(
            TestPlan plan,
            List<TestSession> sessions,
            List<Finding> findings,
            InterfaceEvaluation? evaluation,
            string? customInstructions)
        {
            var tasks = (plan.Tasks ?? new List<TestTask>()).OrderBy(t => t.TaskNumber).ToList();
            var taskCardsHtml = new StringBuilder();
            if (tasks.Any())
            {
                foreach (var t in tasks)
                {
                    taskCardsHtml.AppendLine($@"
                    <article class='task-card'>
                        <div class='task-badge'>Tarea {t.TaskNumber}</div>
                        <h3>{System.Net.WebUtility.HtmlEncode(t.Scenario)}</h3>
                        <p class='muted'>Resultado esperado: {System.Net.WebUtility.HtmlEncode(t.ExpectedResult)}</p>
                        <button type='button' class='btn-primary' onclick=""completeFlow('Tarea {t.TaskNumber}')"">Ejecutar flujo optimizado</button>
                    </article>");
                }
            }
            else
            {
                taskCardsHtml.AppendLine(@"
                <article class='task-card'>
                    <div class='task-badge'>Flujo Principal</div>
                    <h3>Flujo guiado paso a paso</h3>
                    <p class='muted'>Interfaz optimizada con validación en tiempo real y retroalimentación inmediata.</p>
                    <button type='button' class='btn-primary' onclick=""completeFlow('Flujo Principal')"">Probar interacción</button>
                </article>");
            }

            var fixesHtml = new StringBuilder();
            var changesList = new List<object>();
            foreach (var f in findings.Take(5))
            {
                fixesHtml.AppendLine($"<li><strong>{System.Net.WebUtility.HtmlEncode(f.Category)}:</strong> {System.Net.WebUtility.HtmlEncode(f.Recommendation ?? f.Description)}</li>");
                changesList.Add(new
                {
                    title = $"Corrección en {f.Category}",
                    problemAddressed = f.Description,
                    methodOrHeuristic = $"{f.Tool} / {f.Severity}",
                    impact = string.IsNullOrWhiteSpace(f.Recommendation) ? "Reduce fricción y errores del usuario." : f.Recommendation
                });
            }

            if (!changesList.Any())
            {
                changesList.Add(new
                {
                    title = "Jerarquía visual y contraste WCAG AA",
                    problemAddressed = "Posible baja legibilidad y agrupación confusa en la interfaz inicial",
                    methodOrHeuristic = "WCAG 2.1 AA + Gestalt (Región Común y Figura-Fondo)",
                    impact = "Facilita el escaneo visual y reduce el tiempo para completar tareas."
                });
                changesList.Add(new
                {
                    title = "Validación inline y retroalimentación inmediata",
                    problemAddressed = "Prevención y recuperación de errores en formularios",
                    methodOrHeuristic = "Heurísticas de Nielsen H1, H5 y H9",
                    impact = "Evita envíos erróneos y guía al usuario en tiempo real."
                });
            }

            var html = $@"<!DOCTYPE html>
<html lang='es'>
<head>
<meta charset='UTF-8' />
<meta name='viewport' content='width=device-width, initial-scale=1.0' />
<title>Rediseño IHC — {System.Net.WebUtility.HtmlEncode(plan.Product)}</title>
<style>
  :root {{ --bg:#f8fafc; --surface:#ffffff; --text:#0f172a; --muted:#475569; --primary:#1d4ed8; --primary-hover:#1e40af; --border:#e2e8f0; --ok:#047857; --ok-bg:#ecfdf5; }}
  * {{ box-sizing:border-box; }}
  body {{ margin:0; font-family:Inter,system-ui,-apple-system,sans-serif; background:var(--bg); color:var(--text); line-height:1.5; }}
  a:focus-visible, button:focus-visible, input:focus-visible {{ outline:3px solid #2563eb; outline-offset:2px; }}
  header {{ background:var(--surface); border-bottom:1px solid var(--border); padding:16px 24px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; }}
  .brand {{ font-weight:800; font-size:18px; color:var(--primary); }}
  main {{ max-width:1040px; margin:24px auto; padding:0 20px 48px; display:grid; gap:24px; }}
  .hero {{ background:linear-gradient(135deg,#1e3a8a,#2563eb); color:#fff; padding:28px; border-radius:16px; }}
  .hero h1 {{ margin:0 0 8px; font-size:24px; }}
  .hero p {{ margin:0; opacity:.92; }}
  .grid {{ display:grid; grid-template-columns:repeat(auto-fit,minmax(260px,1fr)); gap:16px; }}
  .task-card, .panel {{ background:var(--surface); border:1px solid var(--border); border-radius:14px; padding:20px; box-shadow:0 1px 3px rgba(15,23,42,.05); }}
  .task-badge {{ display:inline-block; background:#dbeafe; color:#1e40af; font-size:12px; font-weight:700; padding:4px 10px; border-radius:999px; margin-bottom:10px; }}
  .muted {{ color:var(--muted); font-size:14px; }}
  .btn-primary {{ background:var(--primary); color:#fff; border:none; border-radius:10px; padding:12px 18px; min-height:44px; font-weight:600; cursor:pointer; width:100%; margin-top:12px; }}
  .btn-primary:hover {{ background:var(--primary-hover); }}
  .toast {{ display:none; background:var(--ok-bg); color:var(--ok); border:1px solid #a7f3d0; padding:14px 16px; border-radius:10px; font-weight:600; }}
  .toast.show {{ display:block; }}
  label {{ display:block; font-weight:600; font-size:14px; margin-bottom:6px; }}
  input {{ width:100%; min-height:44px; padding:10px 12px; border:1px solid #cbd5e1; border-radius:10px; font-size:15px; }}
  .hint {{ font-size:12px; color:var(--muted); margin-top:4px; }}
</style>
</head>
<body>
<header>
  <div class='brand'>{System.Net.WebUtility.HtmlEncode(plan.Product)} · {System.Net.WebUtility.HtmlEncode(plan.EvaluatedModule)}</div>
  <span class='muted'>Rediseño Optimizado IHC / WCAG AA</span>
</header>
<main>
  <div id='status' class='toast' role='status' aria-live='polite'></div>
  <section class='hero'>
    <h1>{System.Net.WebUtility.HtmlEncode(plan.EvaluatedModule)} — Experiencia Rediseñada</h1>
    <p>{System.Net.WebUtility.HtmlEncode(plan.Objective)}</p>
  </section>
  <section>
    <h2>Flujos principales optimizados para las tareas evaluadas</h2>
    <div class='grid'>{taskCardsHtml}</div>
  </section>
  <section class='panel'>
    <h2>Formulario guiado con prevención de errores (Nielsen H5 / H9)</h2>
    <form onsubmit='handleDemoSubmit(event)' novalidate>
      <label for='campo1'>Acción o búsqueda principal *</label>
      <input id='campo1' type='text' required placeholder='Escribe para validar en tiempo real...' oninput='validateLive(this)' />
      <div id='liveHint' class='hint'>Mínimo 3 caracteres para prevenir errores de entrada.</div>
      <button type='submit' class='btn-primary' style='max-width:260px'>Confirmar acción</button>
    </form>
  </section>
  {(fixesHtml.Length > 0 ? $"<section class='panel'><h2>Mejoras aplicadas desde los hallazgos</h2><ul>{fixesHtml}</ul></section>" : "")}
</main>
<script>
  function showStatus(msg) {{
    const el = document.getElementById('status');
    el.textContent = '✓ ' + msg;
    el.classList.add('show');
  }}
  function completeFlow(name) {{ showStatus(name + ' completada con éxito y retroalimentación inmediata (H1).'); }}
  function validateLive(input) {{
    const hint = document.getElementById('liveHint');
    if (input.value.trim().length < 3) {{ hint.textContent = 'Ingresa al menos 3 caracteres.'; hint.style.color = '#b91c1c'; }}
    else {{ hint.textContent = '✓ Entrada válida.'; hint.style.color = '#047857'; }}
  }}
  function handleDemoSubmit(e) {{
    e.preventDefault();
    const val = document.getElementById('campo1').value.trim();
    if (val.length < 3) {{ validateLive(document.getElementById('campo1')); return; }}
    showStatus('Acción registrada correctamente: ' + val);
  }}
</script>
</body>
</html>";

            return (
                $"Rediseño IHC — {plan.EvaluatedModule}",
                html,
                JsonSerializer.Serialize(changesList),
                "Plantilla IHC Local (Fallback)"
            );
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
                    return (string.IsNullOrWhiteSpace(mime) ? "image/png" : mime, trimmed.Substring(commaIdx + 1));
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

        private static string Truncate(string s, int max) =>
            string.IsNullOrEmpty(s) ? "" : (s.Length <= max ? s : s.Substring(0, max) + "...");

        private static string GetGeminiModel()
        {
            var model = Environment.GetEnvironmentVariable("GEMINI_MODEL")?.Trim().Trim('"').Trim('\'');
            return string.IsNullOrWhiteSpace(model) ? "gemini-2.5-flash" : model;
        }

        private static GeneratedPrototypeDto MapToDto(GeneratedPrototype p) => new()
        {
            Id = p.Id,
            TestPlanId = p.TestPlanId,
            Version = p.Version,
            Title = p.Title,
            PromptUsed = p.PromptUsed,
            HtmlCode = p.HtmlCode,
            ChangesSummaryJson = p.ChangesSummaryJson,
            GenerationMode = p.GenerationMode,
            CreatedAt = p.CreatedAt
        };
    }
}
