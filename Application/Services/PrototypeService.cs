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
    public class PrototypeService : IPrototypeService
    {
        private readonly IRepository<GeneratedPrototype> _prototypeRepository;
        private readonly IRepository<TestPlan> _planRepository;
        private readonly IRepository<TestSession> _sessionRepository;
        private readonly IRepository<Finding> _findingRepository;
        private readonly IRepository<InterfaceEvaluation> _evalRepository;
        private readonly IRepository<SprintBacklog> _backlogRepository;

        public PrototypeService(
            IRepository<GeneratedPrototype> prototypeRepository,
            IRepository<TestPlan> planRepository,
            IRepository<TestSession> sessionRepository,
            IRepository<Finding> findingRepository,
            IRepository<InterfaceEvaluation> evalRepository,
            IRepository<SprintBacklog> backlogRepository)
        {
            _prototypeRepository = prototypeRepository;
            _planRepository = planRepository;
            _sessionRepository = sessionRepository;
            _findingRepository = findingRepository;
            _evalRepository = evalRepository;
            _backlogRepository = backlogRepository;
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

            var backlog = (await _backlogRepository.GetAllAsync())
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

            var apiKey = GeminiClientHelper.GetApiKey();

            string title;
            string htmlCode;
            string changesJson;
            string mode;

            if (!string.IsNullOrWhiteSpace(apiKey))
            {
                try
                {
                    (title, htmlCode, changesJson, mode) = await GenerateWithGeminiAsync(
                        plan, sessions, findings, evaluation, backlog, baseProto, dto.CustomInstructions, apiKey);
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"[PrototypeService AI Fallback] {ex.Message}");
                    (title, htmlCode, changesJson, mode) = GenerateFallbackPrototype(plan, sessions, findings, evaluation, ex.Message);
                }
            }
            else
            {
                (title, htmlCode, changesJson, mode) = GenerateFallbackPrototype(plan, sessions, findings, evaluation, "GEMINI_API_KEY no configurada");
            }

            var entity = new GeneratedPrototype
            {
                Id = Guid.NewGuid(),
                TestPlanId = dto.TestPlanId,
                Version = nextVersion,
                Title = string.IsNullOrWhiteSpace(title) ? $"Rediseño IHC v{nextVersion} — {plan.EvaluatedModule}" : title,
                PromptUsed = dto.CustomInstructions ?? "Generación integral basada en captura original, evaluación IHC, tareas, hallazgos, mejoras y Sprint Backlog",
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
            SprintBacklog? backlog,
            GeneratedPrototype? baseProto,
            string? customInstructions,
            string apiKey)
        {
            var screenshots = evaluation != null
                ? GeminiClientHelper.ExtractScreenshots(evaluation.ScreenshotBase64, evaluation.ScreenshotMimeType, maxImages: 6)
                : new List<(string Label, string MimeType, string RawBase64)>();
            var hasScreenshot = screenshots.Any();
            var screensDesc = hasScreenshot
                ? string.Join(", ", screenshots.Select((s, i) => $"Captura {i + 1}: {s.Label}"))
                : "Ninguna captura adjunta";
            var ctx = new StringBuilder();
            ctx.AppendLine($"Proyecto: {plan.ProjectName}");
            ctx.AppendLine($"Producto: {plan.Product}");
            ctx.AppendLine($"Módulo evaluado: {plan.EvaluatedModule}");
            ctx.AppendLine($"Objetivo: {plan.Objective}");
            ctx.AppendLine($"Perfil de usuario objetivo: {plan.UserProfile}");

            if (plan.Tasks != null && plan.Tasks.Any())
            {
                ctx.AppendLine("\n--- TAREAS DE USABILIDAD EVALUADAS ---");
                var logs = sessions.SelectMany(s => s.ObservationLogs).ToList();
                foreach (var t in plan.Tasks.OrderBy(x => x.TaskNumber))
                {
                    var taskLogs = logs.Where(l => l.TestTaskId == t.Id).ToList();
                    var rate = taskLogs.Any() ? Math.Round((double)taskLogs.Count(l => l.TaskSuccess) / taskLogs.Count * 100, 0) : -1;
                    var errors = taskLogs.Sum(l => l.ErrorCount);
                    ctx.AppendLine($"- Tarea #{t.TaskNumber}: {t.Scenario} | Esperado: {t.ExpectedResult} | Máx: {t.MaxTimeSeconds}s" +
                        (rate >= 0 ? $" | Tasa éxito: {rate}%, Errores: {errors}" : ""));
                    foreach (var prob in taskLogs.Where(l => !string.IsNullOrWhiteSpace(l.DetectedProblem) && l.DetectedProblem != "Ninguno").Take(3))
                    {
                        ctx.AppendLine($"  * Problema en sesión: {prob.DetectedProblem} -> Mejora: {prob.ProposedImprovement}");
                    }
                }
            }

            if (evaluation != null)
            {
                ctx.AppendLine("\n--- EVALUACIÓN POR MÉTODOS IHC ---");
                if (!string.IsNullOrWhiteSpace(evaluation.TargetUrl))
                    ctx.AppendLine($"URL referencia: {evaluation.TargetUrl}");
                if (!string.IsNullOrWhiteSpace(evaluation.InterfaceNotes))
                    ctx.AppendLine($"Notas de la interfaz original: {evaluation.InterfaceNotes}");
                if (!string.IsNullOrWhiteSpace(evaluation.HeuristicsJson) && evaluation.HeuristicsJson != "[]")
                    ctx.AppendLine($"Heurísticas de Nielsen: {Truncate(evaluation.HeuristicsJson, 3000)}");
                if (!string.IsNullOrWhiteSpace(evaluation.GestaltJson) && evaluation.GestaltJson != "[]")
                    ctx.AppendLine($"Leyes de Gestalt: {Truncate(evaluation.GestaltJson, 2000)}");
                if (!string.IsNullOrWhiteSpace(evaluation.DcuJson) && evaluation.DcuJson != "{}")
                    ctx.AppendLine($"DCU (Persona/Flujo/Journey): {Truncate(evaluation.DcuJson, 1500)}");
                if (!string.IsNullOrWhiteSpace(evaluation.SusJson) && evaluation.SusJson != "{}")
                    ctx.AppendLine($"Puntaje SUS: {Truncate(evaluation.SusJson, 500)}");
                if (!string.IsNullOrWhiteSpace(evaluation.OriginalHtml))
                    ctx.AppendLine($"HTML Original:\n{Truncate(evaluation.OriginalHtml, 4000)}");
            }

            if (findings.Any())
            {
                ctx.AppendLine("\n--- HALLAZGOS Y ACCIONES DE MEJORA QUE DEBES RESOLVER ---");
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

            if (backlog != null && !string.IsNullOrWhiteSpace(backlog.ContentJson))
            {
                ctx.AppendLine("\n--- HISTORIAS DEL SPRINT BACKLOG ---");
                ctx.AppendLine(Truncate(backlog.ContentJson, 2500));
            }

            if (baseProto != null)
            {
                ctx.AppendLine("\n--- PROTOTIPO ANTERIOR A ITERAR ---");
                ctx.AppendLine(Truncate(baseProto.HtmlCode, 9000));
            }

            if (!string.IsNullOrWhiteSpace(customInstructions))
            {
                ctx.AppendLine($"\n--- INSTRUCCIONES ESPECÍFICAS DEL EVALUADOR ---\n{customInstructions}");
            }

            var screenshotInstruction = hasScreenshot
                ? $@"REGLA CRÍTICA SOBRE LAS CAPTURAS ADJUNTAS ({screenshots.Count} pantalla(s): {screensDesc}) Y LA RETROALIMENTACIÓN PREVIA DEL EQUIPO:
- Se han adjuntado {screenshots.Count} CAPTURA(S) DE PANTALLA REALES de la interfaz evaluada por el equipo.
- DEBES analizar visualmente TODAS las capturas (marca/empresa real, menú lateral/navegación, tarjetas KPI, tablas, formularios, módulos) Y aplicar de forma directa la RETROALIMENTACIÓN PREVIA que el equipo registró en sus notas, Heurísticas de Nielsen, Leyes de Gestalt, pruebas con usuarios, hallazgos y acciones de mejora.
- Si se subieron varias capturas (ej. distintas vistas/módulos del sistema), construye una navegación funcional (menú lateral o pestañas) que permita alternar e interactuar con las pantallas principales rediseñadas dentro del mismo prototipo!
- Si los metadatos del plan contienen texto de prueba sin sentido (como 'ssss', 'dddddd', 'algo'), IGNÓRALOS y usa el nombre real, los módulos reales y el dominio visibles en las capturas."
                : @"REGLA DE CONTENIDO:
- Construye la interfaz real y funcional del producto/módulo descrito en el plan incorporando directamente la retroalimentación previa del equipo, sus pruebas con usuarios, hallazgos y mejoras. NO muestres tarjetas genéricas que digan 'Tarea 1 / Tarea 2'.";

            var prompt = $@"Eres un Diseñador de Producto Principal (Staff UI/UX Designer) y Arquitecto Frontend experto en Interacción Humano-Computador (IHC), Heurísticas de Nielsen, Leyes de Gestalt y Accesibilidad WCAG 2.1 AA.

Tu misión es CONSTRUIR EL REDISEÑO COMPLETO, MODERNO, INTERACTIVO Y DE NIVEL PRODUCCIÓN de la interfaz evaluada, en un único archivo HTML5 autocontenido (`<!DOCTYPE html>...</html>` con `<style>` y `<script>` embebidos, sin dependencias CDN externas).

{screenshotInstruction}

DATOS RECOPILADOS DE LA EVALUACIÓN:
{ctx}

ESTÁNDARES VISUALES Y DE USABILIDAD OBLIGATORIOS EN EL HTML GENERADO:
1. **Diseño visual impecable (salto de calidad evidente respecto al ANTES):**
   - Usa una paleta limpia, moderna y armónica (fondo `#f8fafc`, tarjetas `#ffffff` con bordes sutiles `#e2e8f0` y sombras suaves, acento primario `#2563eb`, estados semánticos con contraste WCAG AA ≥ 4.5:1).
   - Tipografía moderna (`system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`), escala clara de títulos, subtítulos y números KPI grandes y legibles.
   - Usa íconos SVG inline nítidos (16–20px, `stroke='currentColor'`, sin emojis cutres como reemplazo de íconos profesionales).
   - Si la app original tiene sidebar + dashboard + KPIs + tabla, rediseña exactamente ese layout pero mucho más limpio, equilibrado, sin amontonamiento de botones en el header y con jerarquía visual clara (Leyes de Gestalt: Proximidad, Similitud, Región Común, Figura-Fondo).
2. **Interactividad real con JavaScript embebido:**
   - Barra de búsqueda/filtros que **realmente filtren** las filas o tarjetas al escribir.
   - Navegación funcional entre secciones/pestañas o vistas rápidas del menú lateral.
   - Botón principal de acción (ej. '+ Nuevo registro' / '+ Nueva cita' / '+ Crear') que abre un **modal accesible** con validación en tiempo real (Prevención y diagnóstico de errores: Nielsen H5 y H9) y agrega el elemento a la tabla en vivo.
   - Notificaciones toast accesibles (`role='status' aria-live='polite'`, Nielsen H1 Visibilidad del estado) y acción de deshacer/cancelar (Nielsen H3 Control y libertad).
   - Toggle de modo claro/oscuro funcional si aporta valor.
3. **Accesibilidad WCAG 2.1 AA y Diseño 100% Responsive OBLIGATORIO (Escritorio, Tablet y Móvil):**
   - Contraste ≥ 4.5:1 en textos y botones, `:focus-visible` marcado, `<label for=...>` asociados, `aria-label`, landmarks (`<aside>`, `<header>`, `<main>`), targets táctiles ≥ 44px.
   - **Media queries obligatorias** en `<style>`:
     - En `@media (max-width: 820px)` (Tablet y Móvil): el `<aside>`/sidebar DEBE ocultarse fuera de pantalla (`position: fixed; transform: translateX(-100%)`) y mostrarse un botón hamburguesa `☰` en `<header>` que abre/cierra el menú como drawer deslizante con overlay oscuro; `<main>` ocupa el `100%` del ancho (`margin-left: 0`).
     - En `@media (max-width: 520px)` (Móvil): todas las grillas de KPIs y formularios pasan a `grid-template-columns: 1fr`, el `<header>` usa `flex-wrap: wrap`, y **NUNCA** debe existir scroll horizontal en `body` (`overflow-x: hidden`).
     - Todas las `<table>` deben ir dentro de un contenedor `<div style='overflow-x:auto'>`.
4. **Todo en español.**

Devuelve ESTRICTAMENTE un objeto JSON válido (sin markdown fuera del JSON) con esta estructura exacta:
{{
  ""title"": ""Rediseño UX/IHC — [Nombre real de la app o módulo]"",
  ""htmlCode"": ""<!DOCTYPE html><html lang='es'>...</html>"",
  ""changesSummary"": [
    {{
      ""title"": ""Nombre corto y claro de la mejora aplicada"",
      ""problemAddressed"": ""Problema concreto visible en el ANTES o detectado en hallazgos/tareas"",
      ""methodOrHeuristic"": ""Ej. Nielsen H1 / H5 / H8 / Gestalt Región Común / WCAG 1.4.3 Contraste"",
      ""impact"": ""Beneficio concreto para el usuario en la nueva interfaz""
    }}
  ]
}}
Incluye entre 5 y 7 elementos específicos en `changesSummary`.";

            var parts = new List<object> { new { text = prompt } };

            foreach (var shot in screenshots)
            {
                parts.Add(new { text = $"[Captura original evaluada: {shot.Label}]" });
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
                    temperature = 0.35,
                    maxOutputTokens = 16384
                }
            };

            var (rawText, modelUsed) = await GeminiClientHelper.GenerateContentAsync(requestBody, apiKey, perModelTimeoutSeconds: 95);

            rawText = GeminiClientHelper.CleanJsonString(rawText);
            using var parsed = JsonDocument.Parse(rawText);
            var root = parsed.RootElement;

            var title = root.TryGetProperty("title", out var tProp) ? tProp.GetString() ?? "" : "";
            var htmlCode = root.TryGetProperty("htmlCode", out var hProp) ? hProp.GetString() ?? "" : "";
            var changesJson = root.TryGetProperty("changesSummary", out var cProp) ? cProp.GetRawText() : "[]";

            if (string.IsNullOrWhiteSpace(htmlCode))
                throw new Exception("Gemini no devolvió htmlCode.");

            return (title, htmlCode, changesJson, $"Gemini AI ({modelUsed})");
        }

        private static (string title, string htmlCode, string changesJson, string mode) GenerateFallbackPrototype(
            TestPlan plan,
            List<TestSession> sessions,
            List<Finding> findings,
            InterfaceEvaluation? evaluation,
            string reason)
        {
            var tasks = (plan.Tasks ?? new List<TestTask>()).OrderBy(t => t.TaskNumber).ToList();
            var taskCardsHtml = new StringBuilder();
            if (tasks.Any())
            {
                foreach (var t in tasks)
                {
                    taskCardsHtml.AppendLine($@"
                    <article class='task-card'>
                        <div class='task-badge'>Flujo {t.TaskNumber}</div>
                        <h3>{System.Net.WebUtility.HtmlEncode(t.Scenario)}</h3>
                        <p class='muted'>Meta: {System.Net.WebUtility.HtmlEncode(t.ExpectedResult)}</p>
                        <button type='button' class='btn-primary' onclick=""completeFlow('Flujo {t.TaskNumber}')"">Probar flujo optimizado</button>
                    </article>");
                }
            }

            var changesList = new List<object>();
            foreach (var f in findings.Take(5))
            {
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
                    problemAddressed = "Baja legibilidad y agrupación mejorable en la interfaz inicial",
                    methodOrHeuristic = "WCAG 2.1 AA + Gestalt (Región Común y Figura-Fondo)",
                    impact = "Facilita el escaneo visual y reduce el tiempo para completar tareas."
                });
            }

            var html = $@"<!DOCTYPE html>
<html lang='es'>
<head>
<meta charset='UTF-8' />
<meta name='viewport' content='width=device-width, initial-scale=1.0' />
<title>Rediseño IHC — {System.Net.WebUtility.HtmlEncode(plan.Product)}</title>
<style>
  :root {{ --bg:#f8fafc; --surface:#ffffff; --text:#0f172a; --muted:#475569; --primary:#2563eb; --primary-hover:#1d4ed8; --border:#e2e8f0; --ok:#047857; --ok-bg:#ecfdf5; }}
  * {{ box-sizing:border-box; }}
  body {{ margin:0; font-family:system-ui,-apple-system,'Segoe UI',sans-serif; background:var(--bg); color:var(--text); line-height:1.5; }}
  a:focus-visible, button:focus-visible, input:focus-visible {{ outline:3px solid #2563eb; outline-offset:2px; }}
  header {{ background:var(--surface); border-bottom:1px solid var(--border); padding:16px 24px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; }}
  .brand {{ font-weight:800; font-size:18px; color:var(--primary); }}
  main {{ max-width:1040px; margin:24px auto; padding:0 20px 48px; display:grid; gap:24px; }}
  .hero {{ background:linear-gradient(135deg,#1e3a8a,#2563eb); color:#fff; padding:28px; border-radius:16px; }}
  .grid {{ display:grid; grid-template-columns:repeat(auto-fit,minmax(260px,1fr)); gap:16px; }}
  .task-card, .panel {{ background:var(--surface); border:1px solid var(--border); border-radius:14px; padding:20px; box-shadow:0 1px 3px rgba(15,23,42,.05); }}
  .task-badge {{ display:inline-block; background:#dbeafe; color:#1e40af; font-size:12px; font-weight:700; padding:4px 10px; border-radius:999px; margin-bottom:10px; }}
  .muted {{ color:var(--muted); font-size:14px; }}
  .btn-primary {{ background:var(--primary); color:#fff; border:none; border-radius:10px; padding:12px 18px; min-height:44px; font-weight:600; cursor:pointer; width:100%; margin-top:12px; }}
  .btn-primary:hover {{ background:var(--primary-hover); }}
  .toast {{ display:none; background:var(--ok-bg); color:var(--ok); border:1px solid #a7f3d0; padding:14px 16px; border-radius:10px; font-weight:600; }}
  .toast.show {{ display:block; }}
</style>
</head>
<body>
<header>
  <div class='brand'>{System.Net.WebUtility.HtmlEncode(plan.Product)} · {System.Net.WebUtility.HtmlEncode(plan.EvaluatedModule)}</div>
  <span class='muted'>Modo respaldo local (revisa conexión Gemini)</span>
</header>
<main>
  <div id='status' class='toast' role='status' aria-live='polite'></div>
  <section class='hero'>
    <h1>{System.Net.WebUtility.HtmlEncode(plan.EvaluatedModule)} — Propuesta Base IHC</h1>
    <p>{System.Net.WebUtility.HtmlEncode(plan.Objective)}</p>
  </section>
  <section class='grid'>{taskCardsHtml}</section>
</main>
<script>
  function completeFlow(name) {{
    const el = document.getElementById('status');
    el.textContent = '✓ ' + name + ' completado con retroalimentación inmediata (H1).';
    el.classList.add('show');
  }}
</script>
</body>
</html>";

            return (
                $"Rediseño Base (Fallback) — {plan.EvaluatedModule}",
                html,
                JsonSerializer.Serialize(changesList),
                $"Plantilla Local (Fallback: {Truncate(reason, 60)})"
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

        private static string Truncate(string s, int max) =>
            string.IsNullOrEmpty(s) ? "" : (s.Length <= max ? s : s.Substring(0, max) + "...");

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
