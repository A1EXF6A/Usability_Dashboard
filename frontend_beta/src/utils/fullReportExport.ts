import { parseScreenshots } from './screenshots'

export interface FullReportBundle {
    plan: any
    stats: any
    script: any
    tasks: any[]
    sessions: any[]
    observations: any[]
    evaluation: any
    findings: any[]
    actions: any[]
    matrices: any
    backlog: any
    prototype: any
}

function safeJson(raw: any, fallback: any) {
    if (!raw) return fallback
    if (typeof raw !== 'string') return raw
    try { return JSON.parse(raw) } catch { return fallback }
}

function esc(val: any): string {
    return String(val ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
}

export function buildFullReportMarkdown(b: FullReportBundle): string {
    const plan = b.plan || {}
    const stats = b.stats || {}
    const evalData = b.evaluation || {}
    const heuristics: any[] = safeJson(evalData.heuristicsJson, [])
    const gestalt: any[] = safeJson(evalData.gestaltJson, [])
    const dcu: any = safeJson(evalData.dcuJson, {})
    const sus: any = safeJson(evalData.susJson, {})
    const screenshots = parseScreenshots(evalData.screenshotBase64, evalData.screenshotMimeType)
    const backlogData: any = safeJson(b.backlog?.contentJson, null)
    const protoChanges: any[] = safeJson(b.prototype?.changesSummaryJson, [])

    const md: string[] = []
    md.push(`# Reporte Integral de Evaluación de Usabilidad e IHC`)
    md.push(`**Proyecto:** ${plan.projectName || 'N/A'}  `)
    md.push(`**Producto:** ${plan.product || 'N/A'} · **Módulo Evaluado:** ${plan.evaluatedModule || 'N/A'}  `)
    md.push(`**Metodología:** ${plan.methodology || 'N/A'} · **Duración estimada:** ${plan.estimatedDuration || 'N/A'} min  `)
    md.push(`**Fecha de emisión:** ${new Date().toLocaleDateString('es-ES')}`)
    md.push(`\n---\n`)

    md.push(`## 1. Resumen Ejecutivo y Plan de Prueba`)
    md.push(`- **Objetivo:** ${plan.objective || 'N/A'}`)
    md.push(`- **Perfil de usuario:** ${plan.userProfile || 'N/A'}`)
    if (plan.scope) md.push(`- **Alcance:** ${plan.scope}`)
    md.push(`\n### Indicadores Globales (KPIs)`)
    md.push(`| Métrica | Valor |`)
    md.push(`| :--- | :--- |`)
    md.push(`| Observaciones registradas | ${stats.totalObservations ?? b.observations.length} |`)
    md.push(`| Tasa de éxito en tareas | ${stats.successRate ?? 0}% |`)
    md.push(`| Tiempo promedio por tarea | ${Math.round(stats.averageTimeSeconds ?? 0)}s |`)
    md.push(`| Errores totales | ${stats.totalErrors ?? 0} |`)
    md.push(`| Hallazgos totales | ${b.findings.length} |`)
    md.push(`| Acciones de mejora | ${b.actions.length} |`)
    md.push(`| Puntaje SUS | ${sus?.score ?? 'N/A'}/100 (${sus?.grade ?? 'Sin evaluar'}) |`)

    md.push(`\n---\n## 2. Fase 1 — Preparación (Guión del Moderador)`)
    if (b.script) {
        md.push(`- **Introducción:** ${b.script.introduction || '—'}`)
        md.push(`- **Preguntas de seguimiento:** ${b.script.followUpQuestions || '—'}`)
        md.push(`- **Instrucciones de cierre:** ${b.script.closingInstructions || '—'}`)
    } else {
        md.push(`No se registró guión del moderador.`)
    }

    md.push(`\n---\n## 3. Fase 2 — Evaluación IHC (Revisión del Equipo + Complemento IA)`)
    md.push(`- **Capturas evaluadas (${screenshots.length}):** ${screenshots.map(s => s.label).join(', ') || 'Ninguna'}`)
    if (evalData.targetUrl) md.push(`- **URL de referencia:** ${evalData.targetUrl}`)
    if (evalData.interfaceNotes) md.push(`\n### Retroalimentación Previa del Equipo Evaluador\n${evalData.interfaceNotes}`)
    if (evalData.aiSummary) md.push(`\n### Diagnóstico Consolidado (Equipo + IA)\n${evalData.aiSummary}`)

    if (heuristics.length > 0) {
        md.push(`\n### 10 Heurísticas de Jakob Nielsen`)
        md.push(`| ID | Heurística | Severidad (0-4) | Evidencia | Mejora Sugerida |`)
        md.push(`| :--- | :--- | :---: | :--- | :--- |`)
        heuristics.forEach(h => md.push(`| ${h.id} | ${h.name} | ${h.score} | ${h.evidence || '—'} | ${h.recommendation || '—'} |`))
    }

    if (gestalt.length > 0) {
        md.push(`\n### 6 Leyes de Gestalt`)
        md.push(`| ID | Principio | Severidad (0-4) | Evidencia | Mejora Sugerida |`)
        md.push(`| :--- | :--- | :---: | :--- | :--- |`)
        gestalt.forEach(g => md.push(`| ${g.id} | ${g.name} | ${g.score} | ${g.evidence || '—'} | ${g.recommendation || '—'} |`))
    }

    if (dcu?.persona?.name || dcu?.scenario || dcu?.userFlow) {
        md.push(`\n### Diseño Centrado en el Usuario (DCU)`)
        if (dcu.persona?.name) {
            md.push(`- **Persona:** ${dcu.persona.name} (${dcu.persona.age || '?'}, ${dcu.persona.role || '—'})`)
            if (dcu.persona.goals) md.push(`- **Objetivos:** ${dcu.persona.goals}`)
            if (dcu.persona.frustrations) md.push(`- **Frustraciones:** ${dcu.persona.frustrations}`)
        }
        if (dcu.scenario) md.push(`- **Escenario:** ${dcu.scenario}`)
        if (dcu.userFlow) md.push(`- **User Flow:** ${dcu.userFlow}`)
        if (Array.isArray(dcu.journeyMap) && dcu.journeyMap.length > 0) {
            md.push(`\n| Etapa | Acción | Emoción | Punto de dolor | Oportunidad |`)
            md.push(`| :--- | :--- | :--- | :--- | :--- |`)
            dcu.journeyMap.forEach((j: any) => md.push(`| ${j.stage} | ${j.action || '—'} | ${j.emotion || '—'} | ${j.painPoint || '—'} | ${j.opportunity || '—'} |`))
        }
    }

    md.push(`\n---\n## 4. Pruebas con Usuarios y Tareas`)
    if (b.tasks.length > 0) {
        md.push(`| # | Escenario | Resultado Esperado | Métrica | Tiempo Máx. |`)
        md.push(`| :---: | :--- | :--- | :--- | :---: |`)
        b.tasks.forEach(t => md.push(`| T${t.taskNumber} | ${t.scenario} | ${t.expectedResult || '—'} | ${t.mainMetric} | ${t.maxTimeSeconds}s |`))
    }

    if (b.matrices?.tasks?.length && b.matrices?.participantTaskMatrix?.length) {
        md.push(`\n### Matriz Participante × Tarea`)
        md.push(`| Participante | Plataforma | ${b.matrices.tasks.map((t: any) => `T${t.taskNumber}`).join(' | ')} |`)
        md.push(`| :--- | :--- | ${b.matrices.tasks.map(() => ':---').join(' | ')} |`)
        b.matrices.participantTaskMatrix.forEach((row: any) => {
            const cells = row.cells.map((c: any) => !c.executed ? '—' : `${c.taskSuccess ? '✓' : '✗'} ${c.timeSeconds}s (${c.errorCount} err)`)
            md.push(`| ${row.participantName} | ${row.platform} | ${cells.join(' | ')} |`)
        })
    }

    md.push(`\n---\n## 5. Fase 3 — Hallazgos de Usabilidad y Accesibilidad (${b.findings.length})`)
    if (b.findings.length > 0) {
        md.push(`| # | Severidad | Prioridad | Categoría | Herramienta | Hallazgo | Recomendación |`)
        md.push(`| :---: | :--- | :--- | :--- | :--- | :--- | :--- |`)
        b.findings.forEach((f, i) => md.push(`| ${i + 1} | ${f.severity} | ${f.priority} | ${f.category || 'General'} | ${f.tool || 'Manual'} | ${f.description} | ${f.recommendation || '—'} |`))
    } else {
        md.push(`Sin hallazgos registrados.`)
    }

    md.push(`\n---\n## 6. Acciones de Mejora (${b.actions.length})`)
    if (b.actions.length > 0) {
        md.push(`| # | Estado | Prioridad | Acción Correctiva |`)
        md.push(`| :---: | :--- | :--- | :--- |`)
        b.actions.forEach((a, i) => md.push(`| ${i + 1} | ${a.status} | ${a.priority} | ${a.description} |`))
    } else {
        md.push(`Sin acciones de mejora registradas.`)
    }

    if (b.matrices?.priorityMatrix?.length) {
        md.push(`\n### Matriz de Priorización (Severidad × Frecuencia)`)
        md.push(`| Cuadrante | Hallazgo | Severidad | Frecuencia | Mejora |`)
        md.push(`| :--- | :--- | :--- | :--- | :--- |`)
        b.matrices.priorityMatrix.forEach((p: any) => md.push(`| ${p.quadrant} | ${p.description} | ${p.severity} | ${p.frequency} | ${p.recommendation || '—'} |`))
    }

    md.push(`\n---\n## 7. Sprint Backlog Generado`)
    if (backlogData && Array.isArray(backlogData.userStories)) {
        md.push(`- **Sprint:** ${backlogData.sprintName}`)
        md.push(`- **Meta del Sprint:** ${backlogData.sprintGoal}\n`)
        backlogData.userStories.forEach((us: any) => {
            md.push(`### [${us.id}] ${us.title} (Prioridad: ${us.priority})`)
            if (us.origen_hallazgo) md.push(`- **Origen:** ${us.origen_hallazgo}`)
            md.push(`- **Historia:** ${us.description}`)
            if (us.acceptanceCriteria?.length) {
                md.push(`- **Criterios de aceptación:** ${us.acceptanceCriteria.join(' | ')}`)
            }
            if (us.technicalTasks?.length) {
                md.push(`- **Tareas técnicas:** ${us.technicalTasks.map((t: any) => `${t.id} ${t.title} (${t.estimatedHours}h)`).join('; ')}`)
            }
            md.push('')
        })
    } else {
        md.push(`No se generó Sprint Backlog aún.`)
    }

    md.push(`\n---\n## 8. Prototipo IA — Rediseño y Justificación IHC`)
    if (b.prototype) {
        md.push(`- **Versión:** v${b.prototype.version} — **${b.prototype.title}**`)
        md.push(`- **Motor:** ${b.prototype.generationMode}`)
        if (protoChanges.length > 0) {
            md.push(`\n| Mejora Aplicada | Problema Resuelto | Principio / Método IHC | Impacto UX |`)
            md.push(`| :--- | :--- | :--- | :--- |`)
            protoChanges.forEach((c: any) => md.push(`| ${c.title} | ${c.problemAddressed} | ${c.methodOrHeuristic} | ${c.impact} |`))
        }
    } else {
        md.push(`No se ha generado prototipo IA aún.`)
    }

    md.push(`\n---\n*Reporte integral generado automáticamente por Usability Test Dashboard 2.0.*`)
    return md.join('\n')
}

export function downloadFullReportMarkdown(b: FullReportBundle) {
    const content = buildFullReportMarkdown(b)
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `Reporte_Integral_IHC_${(b.plan?.projectName || 'plan').replace(/[^a-z0-9]/gi, '_')}.md`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
}

export function printFullReportPdf(b: FullReportBundle) {
    const plan = b.plan || {}
    const stats = b.stats || {}
    const evalData = b.evaluation || {}
    const heuristics: any[] = safeJson(evalData.heuristicsJson, [])
    const gestalt: any[] = safeJson(evalData.gestaltJson, [])
    const dcu: any = safeJson(evalData.dcuJson, {})
    const sus: any = safeJson(evalData.susJson, {})
    const screenshots = parseScreenshots(evalData.screenshotBase64, evalData.screenshotMimeType)
    const backlogData: any = safeJson(b.backlog?.contentJson, null)
    const protoChanges: any[] = safeJson(b.prototype?.changesSummaryJson, [])

    const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>Reporte Integral IHC — ${esc(plan.projectName || 'Plan de Usabilidad')}</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; color: #0f172a; margin: 0; line-height: 1.45; font-size: 12px; }
  .cover { border-bottom: 3px solid #1d4ed8; padding-bottom: 14px; margin-bottom: 18px; }
  .cover small { text-transform: uppercase; letter-spacing: 0.08em; color: #1d4ed8; font-weight: 700; font-size: 10px; }
  .cover h1 { margin: 4px 0 6px; font-size: 22px; color: #0f172a; }
  .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 14px; margin-top: 10px; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 14px 0; }
  .kpi { border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px; text-align: center; background: #fff; }
  .kpi strong { display: block; font-size: 18px; color: #1d4ed8; }
  .kpi span { font-size: 10px; color: #475569; text-transform: uppercase; }
  h2 { font-size: 15px; color: #1e3a8a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin: 20px 0 10px; page-break-after: avoid; }
  h3 { font-size: 13px; color: #0f172a; margin: 12px 0 6px; page-break-after: avoid; }
  table { width: 100%; border-collapse: collapse; margin: 8px 0 12px; font-size: 11px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; font-weight: 700; color: #0f172a; }
  .box { background: #f8fafc; border-left: 4px solid #2563eb; padding: 10px 12px; border-radius: 4px; margin: 8px 0; white-space: pre-line; }
  .shots { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 10px 0; }
  .shot { border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px; text-align: center; page-break-inside: avoid; }
  .shot img { max-width: 100%; max-height: 220px; object-fit: contain; display: block; margin: 6px auto 0; }
  .badge { display: inline-block; padding: 2px 6px; border-radius: 999px; font-size: 10px; font-weight: 700; background: #e2e8f0; }
  .badge-crit { background: #fee2e2; color: #b91c1c; }
  .badge-high { background: #ffedd5; color: #c2410c; }
  .badge-ok { background: #dcfce7; color: #15803d; }
  .page-break { page-break-before: always; }
  .toolbar { background: #0f172a; color: #fff; padding: 10px 16px; display: flex; justify-content: space-between; align-items: center; position: sticky; top: 0; }
  .toolbar button { background: #2563eb; color: #fff; border: none; border-radius: 6px; padding: 8px 14px; font-weight: 600; cursor: pointer; }
  .wrap { max-width: 960px; margin: 0 auto; padding: 18px; }
  @media print { .toolbar { display: none !important; } .wrap { padding: 0; max-width: none; } }
</style>
</head>
<body>
<div class="toolbar">
  <span>Vista de Impresión — Reporte Integral de Usabilidad e IHC (Guardar como PDF)</span>
  <button onclick="window.print()">Imprimir / Guardar PDF</button>
</div>
<div class="wrap">
  <div class="cover">
    <small>Interacción Humano Computador (IHC) · Reporte Consolidado del Proceso Completo</small>
    <h1>${esc(plan.projectName || 'Plan de Usabilidad')}</h1>
    <div class="meta-grid">
      <div><strong>Producto:</strong> ${esc(plan.product)}</div>
      <div><strong>Módulo evaluado:</strong> ${esc(plan.evaluatedModule)}</div>
      <div><strong>Metodología:</strong> ${esc(plan.methodology)}</div>
      <div><strong>Duración estimada:</strong> ${esc(plan.estimatedDuration || '—')} min</div>
      <div><strong>Perfil de usuario:</strong> ${esc(plan.userProfile)}</div>
      <div><strong>Fecha de emisión:</strong> ${new Date().toLocaleDateString('es-ES')}</div>
    </div>
    <p style="margin:10px 0 0"><strong>Objetivo:</strong> ${esc(plan.objective)}</p>
  </div>

  <div class="kpis">
    <div class="kpi"><strong>${stats.successRate ?? 0}%</strong><span>Éxito en Tareas</span></div>
    <div class="kpi"><strong>${sus?.score ?? 'N/A'}/100</strong><span>Puntaje SUS</span></div>
    <div class="kpi"><strong>${b.findings.length}</strong><span>Hallazgos</span></div>
    <div class="kpi"><strong>${b.actions.length}</strong><span>Acciones de Mejora</span></div>
  </div>

  <h2>1. Revisión Previa del Equipo, Capturas y Evaluación IHC</h2>
  ${evalData.interfaceNotes ? `<div class="box"><strong>Retroalimentación previa del equipo evaluador:</strong>\n${esc(evalData.interfaceNotes)}</div>` : ''}
  ${evalData.aiSummary ? `<div class="box" style="border-left-color:#059669"><strong>Diagnóstico consolidado (Equipo + IA):</strong>\n${esc(evalData.aiSummary)}</div>` : ''}

  ${screenshots.length > 0 ? `
    <h3>Capturas de la Interfaz Evaluada (${screenshots.length})</h3>
    <div class="shots">
      ${screenshots.map((s, i) => `<div class="shot"><strong>#${i + 1} ${esc(s.label)}</strong><img src="${s.dataUrl}" alt="${esc(s.label)}" /></div>`).join('')}
    </div>
  ` : ''}

  ${heuristics.length > 0 ? `
    <h3>10 Heurísticas de Jakob Nielsen</h3>
    <table>
      <thead><tr><th>ID</th><th>Heurística</th><th>Sev. (0-4)</th><th>Evidencia</th><th>Mejora Recomendada</th></tr></thead>
      <tbody>
        ${heuristics.map(h => `<tr><td><strong>${esc(h.id)}</strong></td><td>${esc(h.name)}</td><td>${esc(h.score)}</td><td>${esc(h.evidence || '—')}</td><td>${esc(h.recommendation || '—')}</td></tr>`).join('')}
      </tbody>
    </table>
  ` : ''}

  ${gestalt.length > 0 ? `
    <h3>6 Leyes de Gestalt</h3>
    <table>
      <thead><tr><th>ID</th><th>Principio</th><th>Sev. (0-4)</th><th>Evidencia</th><th>Mejora Recomendada</th></tr></thead>
      <tbody>
        ${gestalt.map(g => `<tr><td><strong>${esc(g.id)}</strong></td><td>${esc(g.name)}</td><td>${esc(g.score)}</td><td>${esc(g.evidence || '—')}</td><td>${esc(g.recommendation || '—')}</td></tr>`).join('')}
      </tbody>
    </table>
  ` : ''}

  ${(dcu?.persona?.name || dcu?.scenario || dcu?.userFlow) ? `
    <h3>Diseño Centrado en el Usuario (DCU)</h3>
    <div class="meta-grid">
      <div><strong>Persona:</strong> ${esc(dcu.persona?.name || '—')} (${esc(dcu.persona?.age || '—')}, ${esc(dcu.persona?.role || '—')})</div>
      <div><strong>Objetivos:</strong> ${esc(dcu.persona?.goals || '—')}</div>
      <div><strong>Frustraciones:</strong> ${esc(dcu.persona?.frustrations || '—')}</div>
      <div><strong>Escenario:</strong> ${esc(dcu.scenario || '—')}</div>
    </div>
    ${dcu.userFlow ? `<p><strong>User Flow:</strong> ${esc(dcu.userFlow)}</p>` : ''}
  ` : ''}

  <h2>2. Tareas Evaluadas y Matriz Participante × Tarea</h2>
  ${b.tasks.length > 0 ? `
    <table>
      <thead><tr><th>#</th><th>Escenario</th><th>Resultado Esperado</th><th>Métrica</th><th>Máx.</th></tr></thead>
      <tbody>
        ${b.tasks.map(t => `<tr><td><strong>T${esc(t.taskNumber)}</strong></td><td>${esc(t.scenario)}</td><td>${esc(t.expectedResult)}</td><td>${esc(t.mainMetric)}</td><td>${esc(t.maxTimeSeconds)}s</td></tr>`).join('')}
      </tbody>
    </table>
  ` : '<p>Sin tareas registradas.</p>'}

  ${(b.matrices?.tasks?.length && b.matrices?.participantTaskMatrix?.length) ? `
    <h3>Matriz Participante × Tarea</h3>
    <table>
      <thead>
        <tr>
          <th>Participante</th>
          <th>Plataforma</th>
          ${b.matrices.tasks.map((t: any) => `<th>T${esc(t.taskNumber)} (≤${esc(t.maxTimeSeconds)}s)</th>`).join('')}
        </tr>
      </thead>
      <tbody>
        ${b.matrices.participantTaskMatrix.map((row: any) => `
          <tr>
            <td><strong>${esc(row.participantName)}</strong><br/><small>${esc(row.participantProfile)}</small></td>
            <td>${esc(row.platform)}</td>
            ${row.cells.map((c: any) => `<td>${!c.executed ? '—' : `<span class="badge ${c.taskSuccess ? 'badge-ok' : 'badge-crit'}">${c.taskSuccess ? 'Éxito' : 'Falló'}</span><br/>${c.timeSeconds}s · ${c.errorCount} err`}</td>`).join('')}
          </tr>
        `).join('')}
      </tbody>
    </table>
  ` : ''}

  <div class="page-break"></div>
  <h2>3. Hallazgos de Usabilidad y Accesibilidad (${b.findings.length})</h2>
  ${b.findings.length > 0 ? `
    <table>
      <thead><tr><th>#</th><th>Severidad</th><th>Categoría / Herramienta</th><th>Hallazgo</th><th>Recomendación</th></tr></thead>
      <tbody>
        ${b.findings.map((f, i) => `
          <tr>
            <td>${i + 1}</td>
            <td><span class="badge ${f.severity === 'Critical' ? 'badge-crit' : f.severity === 'High' ? 'badge-high' : ''}">${esc(f.severity)}</span></td>
            <td><strong>${esc(f.category || 'General')}</strong><br/><small>${esc(f.tool || 'Manual')}</small></td>
            <td>${esc(f.description)}</td>
            <td>${esc(f.recommendation || '—')}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  ` : '<p>Sin hallazgos registrados.</p>'}

  <h2>4. Acciones de Mejora (${b.actions.length})</h2>
  ${b.actions.length > 0 ? `
    <table>
      <thead><tr><th>#</th><th>Estado</th><th>Prioridad</th><th>Descripción de la Mejora</th></tr></thead>
      <tbody>
        ${b.actions.map((a, i) => `<tr><td>${i + 1}</td><td>${esc(a.status)}</td><td>${esc(a.priority)}</td><td>${esc(a.description)}</td></tr>`).join('')}
      </tbody>
    </table>
  ` : '<p>Sin acciones de mejora registradas.</p>'}

  ${b.matrices?.priorityMatrix?.length ? `
    <h3>Matriz de Priorización (Severidad × Frecuencia)</h3>
    <table>
      <thead><tr><th>Cuadrante</th><th>Hallazgo</th><th>Severidad</th><th>Frecuencia</th><th>Mejora</th></tr></thead>
      <tbody>
        ${b.matrices.priorityMatrix.map((p: any) => `<tr><td><strong>${esc(p.quadrant)}</strong></td><td>${esc(p.description)}</td><td>${esc(p.severity)}</td><td>${esc(p.frequency)}</td><td>${esc(p.recommendation || '—')}</td></tr>`).join('')}
      </tbody>
    </table>
  ` : ''}

  <h2>5. Sprint Backlog Generado</h2>
  ${(backlogData && Array.isArray(backlogData.userStories)) ? `
    <p><strong>Sprint:</strong> ${esc(backlogData.sprintName)}<br/><strong>Meta:</strong> ${esc(backlogData.sprintGoal)}</p>
    <table>
      <thead><tr><th>ID</th><th>Historia de Usuario</th><th>Prioridad</th><th>Origen</th><th>Tareas Técnicas</th></tr></thead>
      <tbody>
        ${backlogData.userStories.map((us: any) => `
          <tr>
            <td><strong>${esc(us.id)}</strong></td>
            <td><strong>${esc(us.title)}</strong><br/>${esc(us.description)}</td>
            <td>${esc(us.priority)}</td>
            <td>${esc(us.origen_hallazgo || '—')}</td>
            <td>${(us.technicalTasks || []).map((t: any) => `${esc(t.id)}: ${esc(t.title)} (${t.estimatedHours}h)`).join('<br/>')}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  ` : '<p>Sin Sprint Backlog generado.</p>'}

  <h2>6. Prototipo IA — Mejoras Aplicadas en la Nueva Interfaz</h2>
  ${b.prototype ? `
    <p><strong>Versión:</strong> v${esc(b.prototype.version)} — ${esc(b.prototype.title)} (${esc(b.prototype.generationMode)})</p>
    ${protoChanges.length > 0 ? `
      <table>
        <thead><tr><th>Mejora Aplicada</th><th>Problema Resuelto</th><th>Método / Principio IHC</th><th>Impacto UX</th></tr></thead>
        <tbody>
          ${protoChanges.map((c: any) => `<tr><td><strong>${esc(c.title)}</strong></td><td>${esc(c.problemAddressed)}</td><td>${esc(c.methodOrHeuristic)}</td><td>${esc(c.impact)}</td></tr>`).join('')}
        </tbody>
      </table>
    ` : '<p>Sin detalle de cambios.</p>'}
  ` : '<p>Sin prototipo generado aún.</p>'}
</div>
<script>setTimeout(() => window.print(), 400);</script>
</body>
</html>`

    const win = window.open('', '_blank')
    if (win) {
        win.document.open()
        win.document.write(html)
        win.document.close()
    }
}
