import { useEffect, useState } from 'react'
import { dashboardApi } from '../api'
import { usePlan } from '../context/PlanContext'
import { useToast } from '../App'
import { extractErrorMessage } from '../hooks/useApiError'
import {
    Grid3X3, Download, Printer, CheckCircle2, XCircle, AlertTriangle,
    Layers, GitBranch, Target, Clock, ArrowLeft, ArrowRight
} from 'lucide-react'

interface CriterionItem {
    id: string
    name: string
    score: number
    compliant: boolean
    evidence: string
    recommendation: string
}

export default function Matrices() {
    const { activePlanId, activePlan } = usePlan()
    const { addToast } = useToast()

    const [loading, setLoading] = useState(true)
    const [data, setData] = useState<any>(null)
    const [activeTab, setActiveTab] = useState<'tasks' | 'priority' | 'methods' | 'traceability'>('tasks')

    useEffect(() => {
        if (!activePlanId) { setLoading(false); return }
        setLoading(true)
        dashboardApi.getMatrices(activePlanId)
            .then(res => setData(res.data))
            .catch(err => {
                setData(null)
                addToast(extractErrorMessage(err, 'Error al cargar las matrices'), 'error')
            })
            .finally(() => setLoading(false))
    }, [activePlanId])

    const parseSafe = (json: string | undefined, fallback: any) => {
        try { return json ? JSON.parse(json) : fallback } catch { return fallback }
    }

    const heuristics: CriterionItem[] = parseSafe(data?.methodSummary?.heuristicsJson, [])
    const gestalt: CriterionItem[] = parseSafe(data?.methodSummary?.gestaltJson, [])
    const sus = parseSafe(data?.methodSummary?.susJson, { score: 0, grade: 'Sin evaluar' })

    const handleExportMarkdown = () => {
        if (!data) return
        let md = `# Matrices de Evaluación de Usabilidad — ${data.projectName}\n\n`

        md += `## 1. Matriz Participante × Tarea\n\n`
        if (data.tasks?.length && data.participantTaskMatrix?.length) {
            md += `| Participante | Plataforma | ${data.tasks.map((t: any) => `T${t.taskNumber} (≤${t.maxTimeSeconds}s)`).join(' | ')} |\n`
            md += `| :--- | :--- | ${data.tasks.map(() => ':---').join(' | ')} |\n`
            data.participantTaskMatrix.forEach((row: any) => {
                const cells = row.cells.map((c: any) =>
                    !c.executed ? '—' : `${c.taskSuccess ? '✓' : '✗'} ${c.timeSeconds}s (${c.errorCount} err)`
                )
                md += `| ${row.participantName} | ${row.platform} | ${cells.join(' | ')} |\n`
            })
        } else {
            md += `Sin sesiones/tareas ejecutadas.\n`
        }

        md += `\n## 2. Matriz de Priorización (Severidad vs. Frecuencia)\n\n`
        md += `| Cuadrante | Hallazgo | Severidad | Frecuencia | Mejora Recomendada |\n| :--- | :--- | :--- | :--- | :--- |\n`
        ;(data.priorityMatrix || []).forEach((item: any) => {
            md += `| ${item.quadrant} | ${item.description} | ${item.severity} | ${item.frequency} | ${item.recommendation} |\n`
        })

        md += `\n## 3. Matriz de Heurísticas de Nielsen y Leyes de Gestalt\n\n`
        md += `**Puntaje SUS:** ${sus.score ?? 0}/100 (${sus.grade ?? 'N/A'})\n\n`
        if (heuristics.length > 0) {
            md += `| ID | Heurística | Severidad (0-4) | Cumple | Recomendación |\n| :--- | :--- | :---: | :---: | :--- |\n`
            heuristics.forEach(h => {
                md += `| ${h.id} | ${h.name} | ${h.score} | ${h.score <= 1 ? 'Sí' : 'No'} | ${h.recommendation || '—'} |\n`
            })
        }
        if (gestalt.length > 0) {
            md += `\n| ID | Ley de Gestalt | Severidad (0-4) | Cumple | Recomendación |\n| :--- | :--- | :---: | :---: | :--- |\n`
            gestalt.forEach(g => {
                md += `| ${g.id} | ${g.name} | ${g.score} | ${g.score <= 1 ? 'Sí' : 'No'} | ${g.recommendation || '—'} |\n`
            })
        }

        md += `\n## 4. Matriz de Trazabilidad Completa\n\n`
        md += `| Origen | Hallazgo | Severidad | Acciones de Mejora | Historias Backlog |\n| :--- | :--- | :--- | :--- | :--- |\n`
        ;(data.traceabilityMatrix || []).forEach((r: any) => {
            md += `| ${r.originTool} | ${r.findingDescription} | ${r.severity} | ${(r.improvementActions || []).join('; ') || '—'} | ${(r.linkedUserStories || []).join('; ') || '—'} |\n`
        })

        const blob = new Blob([md], { type: 'text/markdown;charset=utf-8;' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `Matrices_Usabilidad_${(activePlan?.projectName || 'plan').replace(/[^a-z0-9]/gi, '_')}.md`
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        addToast('Matrices exportadas en Markdown', 'success')
    }

    if (loading) {
        return (
            <div className="dashboard-loader">
                <div className="dashboard-spinner" aria-label="Cargando matrices..." />
            </div>
        )
    }

    const quadrants = [
        { key: 'Crítico Inmediato', title: 'Crítico Inmediato', subtitle: 'Severidad Alta/Crítica + Frecuencia Media/Alta', border: 'var(--color-error)', bg: 'rgba(239,68,68,0.06)' },
        { key: 'Alta Prioridad', title: 'Alta Prioridad', subtitle: 'Severidad Alta/Crítica + Frecuencia Baja', border: '#ea580c', bg: 'rgba(234,88,12,0.06)' },
        { key: 'Mejora Rápida', title: 'Mejora Rápida (Quick Wins)', subtitle: 'Severidad Baja/Media + Frecuencia Media/Alta', border: 'var(--color-warning)', bg: 'rgba(245,158,11,0.06)' },
        { key: 'Seguimiento', title: 'Seguimiento / Cosmético', subtitle: 'Severidad Baja/Media + Frecuencia Baja', border: 'var(--color-success)', bg: 'rgba(16,185,129,0.06)' },
    ]

    return (
        <div className="page-container">
            <div className="page-header">
                <div>
                    <h2 className="page-header-title">Matrices Analíticas y Mejoras</h2>
                    <p className="page-header-subtitle">
                        Visualiza resultados cruzados por tarea, priorización de hallazgos, cumplimiento de métodos IHC y trazabilidad hacia mejoras
                    </p>
                </div>
                <div style={{ display: 'flex', gap: 'var(--space-2)' }} className="print:hidden">
                    <button onClick={handleExportMarkdown} disabled={!data} className="btn btn-secondary">
                        <Download size={16} /> Exportar .MD
                    </button>
                    <button onClick={() => window.print()} disabled={!data} className="btn btn-primary">
                        <Printer size={16} /> Imprimir / PDF
                    </button>
                </div>
            </div>

            {/* Tabs */}
            <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }} role="tablist" className="print:hidden">
                {[
                    { id: 'tasks', label: '1. Matriz Participante × Tarea', icon: Grid3X3 },
                    { id: 'priority', label: '2. Matriz Severidad × Frecuencia', icon: Target },
                    { id: 'methods', label: '3. Matriz Nielsen / Gestalt / SUS', icon: Layers },
                    { id: 'traceability', label: '4. Matriz de Trazabilidad', icon: GitBranch },
                ].map(t => (
                    <button
                        key={t.id}
                        role="tab"
                        aria-selected={activeTab === t.id}
                        onClick={() => setActiveTab(t.id as any)}
                        className={`tab-pill ${activeTab === t.id ? 'is-active' : ''}`}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                    >
                        <t.icon size={14} /> {t.label}
                    </button>
                ))}
            </div>

            {/* MATRIZ 1: PARTICIPANTE x TAREA */}
            {activeTab === 'tasks' && (
                <div className="card-layout" style={{ padding: 'var(--space-5)', overflowX: 'auto' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-4)', flexWrap: 'wrap', gap: 8 }}>
                        <div>
                            <h3 style={{ margin: 0, fontSize: 'var(--font-size-md)', fontWeight: 700 }}>Matriz Participante × Tarea (Mapa de Calor)</h3>
                            <p style={{ margin: 0, fontSize: 'var(--font-size-xs)', color: 'var(--text-secondary)' }}>
                                Verde: Éxito sin incidencias · Ámbar: Éxito con exceso de tiempo o errores · Rojo: Tarea fallida
                            </p>
                        </div>
                    </div>

                    {!data?.tasks?.length || !data?.participantTaskMatrix?.length ? (
                        <div className="empty-state-card">
                            <Grid3X3 size={40} className="empty-state-icon" />
                            <h3 className="empty-state-title">Sin datos de ejecución</h3>
                            <p className="empty-state-subtitle">Ejecuta al menos una sesión con tareas y observaciones para generar el mapa de calor.</p>
                        </div>
                    ) : (
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--font-size-xs)' }}>
                            <thead>
                                <tr style={{ borderBottom: '2px solid var(--border-color)', textAlign: 'left' }}>
                                    <th style={{ padding: 10 }}>Participante</th>
                                    <th style={{ padding: 10 }}>Plataforma</th>
                                    {data.tasks.map((t: any) => (
                                        <th key={t.taskId} style={{ padding: 10, textAlign: 'center', minWidth: 120 }} title={t.scenario}>
                                            <div>T{t.taskNumber}</div>
                                            <div style={{ fontWeight: 400, color: 'var(--text-muted)', fontSize: 11 }}>Máx {t.maxTimeSeconds}s</div>
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {data.participantTaskMatrix.map((row: any, idx: number) => (
                                    <tr key={idx} style={{ borderBottom: '1px solid var(--border-color)' }}>
                                        <td style={{ padding: 10 }}>
                                            <div style={{ fontWeight: 700 }}>{row.participantName}</div>
                                            <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>{row.participantProfile}</div>
                                        </td>
                                        <td style={{ padding: 10 }}>{row.platform}</td>
                                        {row.cells.map((cell: any) => {
                                            const bg = !cell.executed
                                                ? 'var(--bg-secondary)'
                                                : !cell.taskSuccess
                                                    ? 'rgba(239, 68, 68, 0.16)'
                                                    : (cell.exceededMaxTime || cell.errorCount > 0)
                                                        ? 'rgba(245, 158, 11, 0.18)'
                                                        : 'rgba(16, 185, 129, 0.16)'
                                            const textColor = !cell.executed
                                                ? 'var(--text-muted)'
                                                : !cell.taskSuccess
                                                    ? 'var(--color-error)'
                                                    : (cell.exceededMaxTime || cell.errorCount > 0)
                                                        ? 'var(--color-warning)'
                                                        : 'var(--color-success)'
                                            return (
                                                <td
                                                    key={cell.taskId}
                                                    style={{ padding: 8, textAlign: 'center', background: bg, borderLeft: '1px solid var(--border-color)' }}
                                                    title={cell.detectedProblem || 'Sin problemas registrados'}
                                                >
                                                    {!cell.executed ? (
                                                        <span style={{ color: 'var(--text-muted)' }}>—</span>
                                                    ) : (
                                                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                                                            <span style={{ fontWeight: 700, color: textColor, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                                                {cell.taskSuccess ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                                                                {cell.taskSuccess ? 'Éxito' : 'Falló'}
                                                            </span>
                                                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                                                <Clock size={11} /> {cell.timeSeconds}s {cell.exceededMaxTime ? '⚠️' : ''}
                                                            </span>
                                                            <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                                                                {cell.errorCount} err · {cell.severity}
                                                            </span>
                                                        </div>
                                                    )}
                                                </td>
                                            )
                                        })}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            )}

            {/* MATRIZ 2: PRIORIZACIÓN SEVERIDAD vs FRECUENCIA */}
            {activeTab === 'priority' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 'var(--space-4)' }}>
                    {quadrants.map(q => {
                        const items = (data?.priorityMatrix || []).filter((i: any) => i.quadrant === q.key)
                        return (
                            <div
                                key={q.key}
                                className="card-layout"
                                style={{ padding: 'var(--space-4)', borderTop: `4px solid ${q.border}`, background: q.bg, display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}
                            >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <div>
                                        <h3 style={{ margin: 0, fontSize: 'var(--font-size-sm)', fontWeight: 800 }}>{q.title}</h3>
                                        <p style={{ margin: 0, fontSize: 11, color: 'var(--text-secondary)' }}>{q.subtitle}</p>
                                    </div>
                                    <span className="badge badge-pendiente" style={{ fontWeight: 800 }}>{items.length}</span>
                                </div>

                                {items.length === 0 ? (
                                    <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)', margin: '8px 0' }}>Sin hallazgos en este cuadrante.</p>
                                ) : (
                                    <div style={{ display: 'grid', gap: 'var(--space-2)' }}>
                                        {items.map((item: any) => (
                                            <div key={item.findingId} className="card-layout" style={{ padding: 'var(--space-3)' }}>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, marginBottom: 4 }}>
                                                    <span className="finding-card-meta-pill finding-card-meta-pill--blue">{item.category}</span>
                                                    <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)' }}>
                                                        {item.severity} · Frec: {item.frequency}
                                                    </span>
                                                </div>
                                                <p style={{ margin: '4px 0', fontSize: 'var(--font-size-xs)', fontWeight: 600 }}>{item.description}</p>
                                                {item.recommendation && (
                                                    <p style={{ margin: '4px 0 0', fontSize: 11, color: 'var(--text-secondary)' }}>
                                                        <strong>Mejora:</strong> {item.recommendation}
                                                    </p>
                                                )}
                                                <div style={{ marginTop: 6, fontSize: 11, color: 'var(--color-primary)', fontWeight: 600 }}>
                                                    Acciones: {item.resolvedActionsCount}/{item.actionsCount} completadas
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )
                    })}
                </div>
            )}

            {/* MATRIZ 3: HEURÍSTICAS DE NIELSEN, GESTALT Y SUS */}
            {activeTab === 'methods' && (
                <div style={{ display: 'grid', gap: 'var(--space-5)' }}>
                    <div className="dashboard-kpi-row">
                        <div className="kpi-card">
                            <div className="kpi-card-content">
                                <div className="kpi-card-value" style={{ color: 'var(--color-primary)' }}>
                                    {heuristics.length ? `${Math.round((heuristics.filter(h => h.score <= 1).length / heuristics.length) * 100)}%` : 'N/A'}
                                </div>
                                <div className="kpi-card-label">Cumplimiento Nielsen (10)</div>
                            </div>
                        </div>
                        <div className="kpi-card">
                            <div className="kpi-card-content">
                                <div className="kpi-card-value" style={{ color: 'var(--color-success)' }}>
                                    {gestalt.length ? `${Math.round((gestalt.filter(g => g.score <= 1).length / gestalt.length) * 100)}%` : 'N/A'}
                                </div>
                                <div className="kpi-card-label">Cumplimiento Gestalt (6)</div>
                            </div>
                        </div>
                        <div className="kpi-card">
                            <div className="kpi-card-content">
                                <div className="kpi-card-value" style={{ color: 'var(--color-warning)' }}>{sus?.score ?? 0}/100</div>
                                <div className="kpi-card-label">SUS ({sus?.grade ?? 'Sin evaluar'})</div>
                            </div>
                        </div>
                        <div className="kpi-card">
                            <div className="kpi-card-content">
                                <div className="kpi-card-value" style={{ color: '#7c3aed' }}>
                                    {data?.methodSummary?.accessibilityResolved ?? 0}/{data?.methodSummary?.accessibilityTotal ?? 0}
                                </div>
                                <div className="kpi-card-label">Accesibilidad Resuelta</div>
                            </div>
                        </div>
                    </div>

                    {!data?.methodSummary?.hasEvaluation ? (
                        <div className="empty-state-card">
                            <AlertTriangle size={40} className="empty-state-icon" />
                            <h3 className="empty-state-title">Sin evaluación de métodos IHC registrada</h3>
                            <p className="empty-state-subtitle">Ve a "Evaluación IHC" en la barra lateral para evaluar Heurísticas de Nielsen, Leyes de Gestalt, DCU y SUS.</p>
                        </div>
                    ) : (
                        <>
                            <div className="card-layout" style={{ padding: 'var(--space-5)', overflowX: 'auto' }}>
                                <h3 style={{ margin: '0 0 12px', fontSize: 'var(--font-size-md)', fontWeight: 700 }}>Matriz de 10 Heurísticas de Jakob Nielsen</h3>
                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--font-size-xs)' }}>
                                    <thead>
                                        <tr style={{ borderBottom: '2px solid var(--border-color)', textAlign: 'left' }}>
                                            <th style={{ padding: 8 }}>ID</th>
                                            <th style={{ padding: 8 }}>Heurística</th>
                                            <th style={{ padding: 8, textAlign: 'center' }}>Severidad (0-4)</th>
                                            <th style={{ padding: 8, textAlign: 'center' }}>Estado</th>
                                            <th style={{ padding: 8 }}>Evidencia</th>
                                            <th style={{ padding: 8 }}>Mejora Sugerida</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {heuristics.map(h => (
                                            <tr key={h.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                                                <td style={{ padding: 8, fontWeight: 700 }}>{h.id}</td>
                                                <td style={{ padding: 8, fontWeight: 600 }}>{h.name}</td>
                                                <td style={{ padding: 8, textAlign: 'center', fontWeight: 700 }}>{h.score}</td>
                                                <td style={{ padding: 8, textAlign: 'center' }}>
                                                    <span className={`badge ${h.score <= 1 ? 'badge-completada' : h.score === 2 ? 'badge-media' : 'badge-critica'}`}>
                                                        {h.score <= 1 ? 'Cumple' : h.score === 2 ? 'Mejorable' : 'Crítico'}
                                                    </span>
                                                </td>
                                                <td style={{ padding: 8 }}>{h.evidence || '—'}</td>
                                                <td style={{ padding: 8 }}>{h.recommendation || '—'}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            <div className="card-layout" style={{ padding: 'var(--space-5)', overflowX: 'auto' }}>
                                <h3 style={{ margin: '0 0 12px', fontSize: 'var(--font-size-md)', fontWeight: 700 }}>Matriz de Leyes de Gestalt</h3>
                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--font-size-xs)' }}>
                                    <thead>
                                        <tr style={{ borderBottom: '2px solid var(--border-color)', textAlign: 'left' }}>
                                            <th style={{ padding: 8 }}>ID</th>
                                            <th style={{ padding: 8 }}>Principio Gestalt</th>
                                            <th style={{ padding: 8, textAlign: 'center' }}>Severidad (0-4)</th>
                                            <th style={{ padding: 8, textAlign: 'center' }}>Estado</th>
                                            <th style={{ padding: 8 }}>Evidencia</th>
                                            <th style={{ padding: 8 }}>Mejora Sugerida</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {gestalt.map(g => (
                                            <tr key={g.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                                                <td style={{ padding: 8, fontWeight: 700 }}>{g.id}</td>
                                                <td style={{ padding: 8, fontWeight: 600 }}>{g.name}</td>
                                                <td style={{ padding: 8, textAlign: 'center', fontWeight: 700 }}>{g.score}</td>
                                                <td style={{ padding: 8, textAlign: 'center' }}>
                                                    <span className={`badge ${g.score <= 1 ? 'badge-completada' : g.score === 2 ? 'badge-media' : 'badge-critica'}`}>
                                                        {g.score <= 1 ? 'Cumple' : g.score === 2 ? 'Mejorable' : 'Crítico'}
                                                    </span>
                                                </td>
                                                <td style={{ padding: 8 }}>{g.evidence || '—'}</td>
                                                <td style={{ padding: 8 }}>{g.recommendation || '—'}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </>
                    )}
                </div>
            )}

            {/* MATRIZ 4: TRAZABILIDAD COMPLETA */}
            {activeTab === 'traceability' && (
                <div className="card-layout" style={{ padding: 'var(--space-5)', overflowX: 'auto' }}>
                    <h3 style={{ margin: '0 0 12px', fontSize: 'var(--font-size-md)', fontWeight: 700 }}>
                        Matriz de Trazabilidad (Método / Origen → Hallazgo → Mejora → Sprint Backlog)
                    </h3>
                    {!data?.traceabilityMatrix?.length ? (
                        <div className="empty-state-card">
                            <GitBranch size={40} className="empty-state-icon" />
                            <h3 className="empty-state-title">Sin hallazgos registrados</h3>
                            <p className="empty-state-subtitle">Registra hallazgos y acciones de mejora para ver la trazabilidad completa.</p>
                        </div>
                    ) : (
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--font-size-xs)' }}>
                            <thead>
                                <tr style={{ borderBottom: '2px solid var(--border-color)', textAlign: 'left' }}>
                                    <th style={{ padding: 10 }}>Origen / Herramienta</th>
                                    <th style={{ padding: 10 }}>Hallazgo</th>
                                    <th style={{ padding: 10 }}>Severidad / Prioridad</th>
                                    <th style={{ padding: 10 }}>Acciones de Mejora</th>
                                    <th style={{ padding: 10 }}>Historias en Backlog</th>
                                </tr>
                            </thead>
                            <tbody>
                                {data.traceabilityMatrix.map((row: any) => (
                                    <tr key={row.findingId} style={{ borderBottom: '1px solid var(--border-color)' }}>
                                        <td style={{ padding: 10 }}>
                                            <div style={{ fontWeight: 700 }}>{row.originTool}</div>
                                            <div style={{ color: 'var(--text-muted)' }}>{row.category}</div>
                                        </td>
                                        <td style={{ padding: 10 }}>
                                            <div style={{ fontWeight: 600 }}>{row.findingDescription}</div>
                                            {row.recommendation && <div style={{ color: 'var(--text-secondary)', marginTop: 4 }}>Rec: {row.recommendation}</div>}
                                        </td>
                                        <td style={{ padding: 10 }}>
                                            <span className={`badge ${row.severity === 'Critical' ? 'badge-critica' : row.severity === 'High' ? 'badge-alta' : 'badge-media'}`}>
                                                {row.severity}
                                            </span>
                                            <div style={{ marginTop: 4, fontSize: 11, color: 'var(--text-muted)' }}>Prio: {row.priority}</div>
                                        </td>
                                        <td style={{ padding: 10 }}>
                                            {row.improvementActions?.length ? (
                                                <ul style={{ margin: 0, paddingLeft: 16 }}>
                                                    {row.improvementActions.map((a: string, i: number) => (
                                                        <li key={i}>{a} <strong>({row.actionStatuses?.[i]})</strong></li>
                                                    ))}
                                                </ul>
                                            ) : 'Sin acciones aún'}
                                        </td>
                                        <td style={{ padding: 10 }}>
                                            {row.linkedUserStories?.length ? (
                                                <ul style={{ margin: 0, paddingLeft: 16 }}>
                                                    {row.linkedUserStories.map((s: string, i: number) => <li key={i}>{s}</li>)}
                                                </ul>
                                            ) : 'Sin vincular'}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            )}

            {/* Barra de navegación entre matrices */}
            {(() => {
                const orderedTabs: { id: 'tasks' | 'priority' | 'methods' | 'traceability'; short: string }[] = [
                    { id: 'tasks', short: '1. Participante × Tarea' },
                    { id: 'priority', short: '2. Severidad × Frecuencia' },
                    { id: 'methods', short: '3. Nielsen / Gestalt / SUS' },
                    { id: 'traceability', short: '4. Trazabilidad' },
                ]
                const currentIdx = orderedTabs.findIndex(t => t.id === activeTab)
                const prevTab = currentIdx > 0 ? orderedTabs[currentIdx - 1] : null
                const nextTab = currentIdx < orderedTabs.length - 1 ? orderedTabs[currentIdx + 1] : null

                const goToTab = (id: 'tasks' | 'priority' | 'methods' | 'traceability') => {
                    setActiveTab(id)
                    const contentEl = document.querySelector('.layout-content')
                    if (contentEl) contentEl.scrollTo({ top: 0, behavior: 'smooth' })
                    else window.scrollTo({ top: 0, behavior: 'smooth' })
                }

                return (
                    <div
                        className="card-layout print:hidden"
                        style={{
                            padding: 'var(--space-4) var(--space-5)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: 'var(--space-3)',
                            marginTop: 'var(--space-2)'
                        }}
                    >
                        <button
                            type="button"
                            onClick={() => prevTab && goToTab(prevTab.id)}
                            disabled={!prevTab}
                            className="btn btn-secondary"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, opacity: prevTab ? 1 : 0.45 }}
                        >
                            <ArrowLeft size={16} aria-hidden="true" />
                            {prevTab ? `Anterior: ${prevTab.short}` : 'Primera matriz'}
                        </button>

                        <span style={{ fontSize: 'var(--font-size-xs)', fontWeight: 700, color: 'var(--text-secondary)' }}>
                            Matriz {currentIdx + 1} de {orderedTabs.length}
                        </span>

                        <button
                            type="button"
                            onClick={() => nextTab && goToTab(nextTab.id)}
                            disabled={!nextTab}
                            className="btn btn-primary"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, opacity: nextTab ? 1 : 0.45 }}
                        >
                            {nextTab ? `Siguiente: ${nextTab.short}` : 'Última matriz'}
                            <ArrowRight size={16} aria-hidden="true" />
                        </button>
                    </div>
                )
            })()}
        </div>
    )
}
