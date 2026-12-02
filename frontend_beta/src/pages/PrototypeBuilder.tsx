import { useEffect, useState } from 'react'
import {
    prototypesApi, interfaceEvaluationsApi, dashboardApi, moderatorScriptsApi,
    testTasksApi, testSessionsApi, observationLogsApi, findingsApi,
    improvementActionsApi, sprintBacklogApi
} from '../api'
import { usePlan } from '../context/PlanContext'
import { useToast } from '../App'
import { extractErrorMessage } from '../hooks/useApiError'
import { type ScreenshotItem, parseScreenshots } from '../utils/screenshots'
import { downloadFullReportMarkdown, printFullReportPdf } from '../utils/fullReportExport'
import { enhancePrototypeResponsiveHtml } from '../utils/responsivePrototype'
import {
    Sparkles, Monitor, Tablet, Smartphone, Download, Copy, Code2,
    Columns2, Trash2, Wand2, CheckCircle2, RefreshCw, AlertTriangle,
    ExternalLink, FileText, Printer
} from 'lucide-react'

interface ChangeItem {
    title: string
    problemAddressed: string
    methodOrHeuristic: string
    impact: string
}

interface PrototypeItem {
    id: string
    testPlanId: string
    version: number
    title: string
    promptUsed: string
    htmlCode: string
    changesSummaryJson: string
    generationMode: string
    createdAt: string
}

export default function PrototypeBuilder() {
    const { activePlanId, activePlan, isReadOnly, refreshGates } = usePlan()
    const { addToast } = useToast()

    const [prototypes, setPrototypes] = useState<PrototypeItem[]>([])
    const [selectedId, setSelectedId] = useState<string>('')
    const [originalScreenshots, setOriginalScreenshots] = useState<ScreenshotItem[]>([])
    const [activeShotIdx, setActiveShotIdx] = useState(0)
    const [loading, setLoading] = useState(true)
    const [generating, setGenerating] = useState(false)
    const [exportingReport, setExportingReport] = useState(false)
    const [customInstructions, setCustomInstructions] = useState('')
    const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop')
    const [viewMode, setViewMode] = useState<'after' | 'compare' | 'before' | 'code'>('after')

    const loadData = async (planId: string) => {
        if (!planId) { setLoading(false); return }
        setLoading(true)
        try {
            const [protoRes, evalRes] = await Promise.all([
                prototypesApi.getByPlan(planId).catch(() => ({ data: [] })),
                interfaceEvaluationsApi.getByPlan(planId).catch(() => ({ data: null })),
            ])
            const list: PrototypeItem[] = protoRes.data ?? []
            setPrototypes(list)
            setSelectedId(prev => (list.some(p => p.id === prev) ? prev : (list[0]?.id || '')))
            const shots = parseScreenshots(evalRes.data?.screenshotBase64, evalRes.data?.screenshotMimeType)
            setOriginalScreenshots(shots)
            setActiveShotIdx(0)
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadData(activePlanId)
    }, [activePlanId])

    const activeProto = prototypes.find(p => p.id === selectedId) || prototypes[0] || null
    const isFallback = !!activeProto?.generationMode?.toLowerCase().includes('fallback')
    const activeShot = originalScreenshots[activeShotIdx] || originalScreenshots[0] || null

    const changes: ChangeItem[] = (() => {
        try { return activeProto?.changesSummaryJson ? JSON.parse(activeProto.changesSummaryJson) : [] } catch { return [] }
    })()

    const handleGenerate = async (iterateFromCurrent: boolean) => {
        if (!activePlanId) return
        setGenerating(true)
        try {
            addToast(
                iterateFromCurrent
                    ? 'Iterando interfaz mejorada con Gemini IA...'
                    : 'Construyendo interfaz a partir de tu revisión previa, capturas, tareas, hallazgos y backlog...',
                'success'
            )
            const res = await prototypesApi.generate({
                testPlanId: activePlanId,
                customInstructions: customInstructions.trim() || undefined,
                basePrototypeId: iterateFromCurrent && activeProto ? activeProto.id : undefined,
            })
            const created: PrototypeItem = res.data
            setPrototypes(prev => [created, ...prev])
            setSelectedId(created.id)
            setCustomInstructions('')
            if (created.generationMode?.toLowerCase().includes('fallback')) {
                addToast('Se generó con plantilla local porque Gemini no respondió. Verifica tu GEMINI_API_KEY e intenta de nuevo.', 'error')
            } else {
                addToast(`Interfaz v${created.version} construida con ${created.generationMode}`, 'success')
            }
            refreshGates()
        } catch (err) {
            addToast(extractErrorMessage(err, 'Error al generar el prototipo con IA'), 'error')
        } finally {
            setGenerating(false)
        }
    }

    const handleExportFullProcess = async (format: 'md' | 'pdf') => {
        if (!activePlanId) return
        setExportingReport(true)
        try {
            const [statsRes, scriptRes, tasksRes, sessionsRes, obsRes, evalRes, findingsRes, matricesRes, backlogRes] = await Promise.all([
                dashboardApi.getStats(activePlanId).catch(() => ({ data: {} })),
                moderatorScriptsApi.getByPlan(activePlanId).catch(() => ({ data: null })),
                testTasksApi.getByPlan(activePlanId).catch(() => ({ data: [] })),
                testSessionsApi.getAll(activePlanId).catch(() => ({ data: [] })),
                observationLogsApi.getAll().catch(() => ({ data: [] })),
                interfaceEvaluationsApi.getByPlan(activePlanId).catch(() => ({ data: null })),
                findingsApi.getByPlan(activePlanId).catch(() => ({ data: [] })),
                dashboardApi.getMatrices(activePlanId).catch(() => ({ data: null })),
                sprintBacklogApi.getByPlan(activePlanId).catch(() => ({ data: null })),
            ])

            const findings = findingsRes.data ?? []
            const sessions = sessionsRes.data ?? []
            const sessionIds = new Set(sessions.map((s: any) => s.id))
            const observations = (obsRes.data ?? []).filter((o: any) => sessionIds.has(o.testSessionId))

            const actionResponses = await Promise.all(
                findings.map((f: any) => improvementActionsApi.getByFinding(f.id).catch(() => ({ data: [] })))
            )
            const actions = actionResponses.flatMap(r => r.data ?? [])

            const bundle = {
                plan: activePlan,
                stats: statsRes.data,
                script: scriptRes.data,
                tasks: tasksRes.data ?? [],
                sessions,
                observations,
                evaluation: evalRes.data,
                findings,
                actions,
                matrices: matricesRes.data,
                backlog: backlogRes.data,
                prototype: activeProto,
            }

            if (format === 'md') {
                downloadFullReportMarkdown(bundle)
                addToast('Reporte integral completo descargado en Markdown (.md)', 'success')
            } else {
                printFullReportPdf(bundle)
                addToast('Vista de Reporte Integral lista para guardar como PDF', 'success')
            }
        } catch (err) {
            addToast(extractErrorMessage(err, 'Error al compilar el reporte integral'), 'error')
        } finally {
            setExportingReport(false)
        }
    }

    const handleDelete = async (id: string) => {
        try {
            await prototypesApi.delete(id)
            const remaining = prototypes.filter(p => p.id !== id)
            setPrototypes(remaining)
            setSelectedId(remaining[0]?.id || '')
            addToast('Versión eliminada', 'success')
            refreshGates()
        } catch (err) {
            addToast(extractErrorMessage(err, 'Error al eliminar versión'), 'error')
        }
    }

    const handleDownloadHtml = () => {
        if (!activeProto) return
        const blob = new Blob([enhancePrototypeResponsiveHtml(activeProto.htmlCode)], { type: 'text/html;charset=utf-8;' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `Interfaz_Redisenada_v${activeProto.version}_${(activePlan?.projectName || 'plan').replace(/[^a-z0-9]/gi, '_')}.html`
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        addToast('Archivo HTML descargado', 'success')
    }

    const handleOpenFullScreen = () => {
        if (!activeProto) return
        const blob = new Blob([enhancePrototypeResponsiveHtml(activeProto.htmlCode)], { type: 'text/html;charset=utf-8;' })
        const url = URL.createObjectURL(blob)
        window.open(url, '_blank', 'noopener,noreferrer')
    }

    const handleCopyCode = async () => {
        if (!activeProto) return
        await navigator.clipboard.writeText(activeProto.htmlCode)
        addToast('Código HTML copiado al portapapeles', 'success')
    }

    const viewportWidth = viewport === 'mobile' ? '390px' : viewport === 'tablet' ? '768px' : '100%'

    if (loading) {
        return (
            <div className="dashboard-loader">
                <div className="dashboard-spinner" aria-label="Cargando prototipos..." />
            </div>
        )
    }

    return (
        <div className="page-container">
            <div className="page-header">
                <div>
                    <h2 className="page-header-title">Prototipo IA y Reporte Integral</h2>
                    <p className="page-header-subtitle">
                        Reconstruye la interfaz en base a tu revisión previa, múltiples capturas, tareas, hallazgos y backlog, y exporta todo el proceso en un solo PDF o Markdown
                    </p>
                </div>
                <button
                    onClick={() => handleGenerate(false)}
                    disabled={!activePlanId || isReadOnly || generating}
                    className="btn btn-primary"
                >
                    <Sparkles size={16} />
                    {generating ? 'Construyendo interfaz con IA...' : 'Generar Nueva Interfaz con IA'}
                </button>
            </div>

            {isReadOnly && activePlan && (
                <div className="readonly-banner" role="status">
                    <AlertTriangle size={16} className="flex-shrink-0" />
                    <span>El plan "<strong>{activePlan.projectName}</strong>" está en modo solo lectura.</span>
                </div>
            )}

            {/* Tarjeta destacada: Exportar TODO el proceso en un solo PDF / MD */}
            <div className="card-layout" style={{ padding: 'var(--space-4) var(--space-5)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, borderLeft: '4px solid var(--color-success)' }}>
                <div>
                    <strong style={{ fontSize: 'var(--font-size-sm)', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <FileText size={16} style={{ color: 'var(--color-success)' }} />
                        Resumen Integral de Todo el Proceso (Un solo documento)
                    </strong>
                    <p style={{ margin: '2px 0 0', fontSize: 'var(--font-size-xs)', color: 'var(--text-secondary)' }}>
                        Consolida Plan, Capturas, Revisión del Equipo + IA, Heurísticas, Gestalt, DCU, SUS, Tareas, Matrices, Hallazgos, Acciones de Mejora, Sprint Backlog y Prototipo IA.
                    </p>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                        onClick={() => handleExportFullProcess('md')}
                        disabled={!activePlanId || exportingReport}
                        className="btn btn-secondary"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                    >
                        <Download size={15} /> {exportingReport ? 'Compilando...' : 'Descargar Todo (.MD)'}
                    </button>
                    <button
                        onClick={() => handleExportFullProcess('pdf')}
                        disabled={!activePlanId || exportingReport}
                        className="btn btn-primary"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                    >
                        <Printer size={15} /> {exportingReport ? 'Compilando...' : 'Ver / Guardar Todo en 1 PDF'}
                    </button>
                </div>
            </div>

            {isFallback && (
                <div className="warning-banner" role="alert">
                    <AlertTriangle size={18} className="flex-shrink-0" />
                    <div style={{ fontSize: 'var(--font-size-sm)' }}>
                        <strong>Aviso:</strong> Esta versión se generó con la <strong>plantilla local de respaldo</strong> ({activeProto?.generationMode}). Haz clic en <strong>"Generar Nueva Interfaz con IA"</strong> para reconstruir la interfaz real con Gemini.
                    </div>
                </div>
            )}

            {/* Barra de instrucciones / iteración */}
            <div className="card-layout" style={{ padding: 'var(--space-4)', display: 'flex', gap: 'var(--space-3)', flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                    value={customInstructions}
                    onChange={e => setCustomInstructions(e.target.value)}
                    className="form-input"
                    style={{ flex: 1, minWidth: 260 }}
                    placeholder={activeProto
                        ? 'Pide ajustes específicos basados en tu retroalimentación (ej: "Incluye navegación entre las 3 pantallas subidas y agrega filtro en la tabla")...'
                        : 'Instrucciones adicionales opcionales para el rediseño IA...'}
                    disabled={isReadOnly || generating}
                />
                {activeProto && (
                    <button
                        onClick={() => handleGenerate(true)}
                        disabled={!activePlanId || isReadOnly || generating}
                        className="btn btn-secondary"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                    >
                        <RefreshCw size={15} /> Iterar v{activeProto.version} con IA
                    </button>
                )}
            </div>

            {!activeProto ? (
                <div className="empty-state-card" style={{ padding: 'var(--space-12)' }}>
                    <Wand2 size={48} className="empty-state-icon" style={{ color: 'var(--color-primary)' }} />
                    <h3 className="empty-state-title">Aún no se ha construido una interfaz rediseñada</h3>
                    <p className="empty-state-subtitle" style={{ maxWidth: 560, margin: '8px auto 16px' }}>
                        Haz clic en <strong>"Generar Nueva Interfaz con IA"</strong> para que Gemini construya el rediseño interactivo tomando tus {originalScreenshots.length} captura(s), la retroalimentación previa del equipo, tareas, hallazgos, acciones de mejora y Sprint Backlog.
                    </p>
                    <button onClick={() => handleGenerate(false)} disabled={!activePlanId || isReadOnly || generating} className="btn btn-primary">
                        <Sparkles size={16} /> Construir Primera Interfaz con IA
                    </button>
                </div>
            ) : (
                <div style={{ display: 'grid', gap: 'var(--space-5)' }}>
                    {/* Toolbar de versiones, modos de vista y viewport */}
                    <div className="card-layout" style={{ padding: 'var(--space-3) var(--space-4)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span style={{ fontSize: 'var(--font-size-xs)', fontWeight: 700, color: 'var(--text-secondary)' }}>Versión:</span>
                            {prototypes.map(p => (
                                <button
                                    key={p.id}
                                    onClick={() => setSelectedId(p.id)}
                                    className={`tab-pill ${activeProto.id === p.id ? 'is-active' : ''}`}
                                >
                                    v{p.version}
                                </button>
                            ))}
                            <span className={`badge ${isFallback ? 'badge-alta' : 'badge-completada'}`}>{activeProto.generationMode}</span>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <button onClick={() => setViewMode('after')} className={`btn btn-sm ${viewMode === 'after' ? 'btn-primary' : 'btn-secondary'}`}>
                                Después (Rediseño)
                            </button>
                            {originalScreenshots.length > 0 && (
                                <>
                                    <button onClick={() => setViewMode('before')} className={`btn btn-sm ${viewMode === 'before' ? 'btn-primary' : 'btn-secondary'}`}>
                                        Antes ({originalScreenshots.length})
                                    </button>
                                    <button onClick={() => setViewMode('compare')} className={`btn btn-sm ${viewMode === 'compare' ? 'btn-primary' : 'btn-secondary'}`}>
                                        <Columns2 size={14} /> Lado a Lado
                                    </button>
                                </>
                            )}
                            <button onClick={() => setViewMode('code')} className={`btn btn-sm ${viewMode === 'code' ? 'btn-primary' : 'btn-secondary'}`}>
                                <Code2 size={14} /> Código
                            </button>

                            <span style={{ width: 1, height: 20, background: 'var(--border-color)', margin: '0 4px' }} />

                            <button onClick={() => setViewport('desktop')} className={`btn btn-sm ${viewport === 'desktop' ? 'btn-primary' : 'btn-secondary'}`} title="Vista Escritorio">
                                <Monitor size={14} />
                            </button>
                            <button onClick={() => setViewport('tablet')} className={`btn btn-sm ${viewport === 'tablet' ? 'btn-primary' : 'btn-secondary'}`} title="Vista Tablet">
                                <Tablet size={14} />
                            </button>
                            <button onClick={() => setViewport('mobile')} className={`btn btn-sm ${viewport === 'mobile' ? 'btn-primary' : 'btn-secondary'}`} title="Vista Móvil">
                                <Smartphone size={14} />
                            </button>

                            <button onClick={handleOpenFullScreen} className="btn btn-sm btn-secondary" title="Abrir en pantalla completa">
                                <ExternalLink size={14} /> Pantalla Completa
                            </button>
                            <button onClick={handleCopyCode} className="btn btn-sm btn-secondary" title="Copiar HTML">
                                <Copy size={14} />
                            </button>
                            <button onClick={handleDownloadHtml} className="btn btn-sm btn-primary">
                                <Download size={14} /> .HTML
                            </button>
                            {!isReadOnly && (
                                <button onClick={() => handleDelete(activeProto.id)} className="btn btn-sm btn-danger" title="Eliminar versión">
                                    <Trash2 size={14} />
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Área de visualización */}
                    {viewMode === 'code' ? (
                        <div className="card-layout" style={{ padding: 'var(--space-4)' }}>
                            <pre style={{ margin: 0, maxHeight: 620, overflow: 'auto', fontSize: 12, fontFamily: 'monospace', whiteSpace: 'pre-wrap' }}>
                                {activeProto.htmlCode}
                            </pre>
                        </div>
                    ) : viewMode === 'before' && activeShot ? (
                        <div className="card-layout" style={{ padding: 'var(--space-4)', display: 'flex', flexDirection: 'column', gap: 12 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                                <div style={{ fontWeight: 700, fontSize: 'var(--font-size-sm)', color: 'var(--color-error)' }}>
                                    ANTES — {activeShot.label}
                                </div>
                                {originalScreenshots.length > 1 && (
                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                        {originalScreenshots.map((s, idx) => (
                                            <button key={s.id} onClick={() => setActiveShotIdx(idx)} className={`tab-pill ${idx === activeShotIdx ? 'is-active' : ''}`}>
                                                #{idx + 1} {s.label}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                            <div style={{ background: 'var(--bg-secondary)', padding: 16, borderRadius: 'var(--radius-lg)', border: '1px solid var(--border-color)', textAlign: 'center' }}>
                                <img
                                    src={activeShot.dataUrl}
                                    alt={activeShot.label}
                                    style={{ maxWidth: '100%', maxHeight: 680, objectFit: 'contain', borderRadius: 'var(--radius-md)' }}
                                />
                            </div>
                        </div>
                    ) : (
                        <div style={{
                            display: 'grid',
                            gridTemplateColumns: viewMode === 'compare' && activeShot ? 'repeat(auto-fit, minmax(460px, 1fr))' : '1fr',
                            gap: 'var(--space-4)'
                        }}>
                            {viewMode === 'compare' && activeShot && (
                                <div className="card-layout" style={{ padding: 'var(--space-4)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                                        <div style={{ fontWeight: 700, fontSize: 'var(--font-size-sm)', color: 'var(--color-error)' }}>
                                            ANTES — {activeShot.label}
                                        </div>
                                        {originalScreenshots.length > 1 && (
                                            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                                                {originalScreenshots.map((s, idx) => (
                                                    <button key={s.id} onClick={() => setActiveShotIdx(idx)} className={`tab-pill ${idx === activeShotIdx ? 'is-active' : ''}`} style={{ fontSize: 11, padding: '2px 8px' }}>
                                                        #{idx + 1}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-secondary)', padding: 12, borderRadius: 'var(--radius-lg)', border: '1px solid var(--border-color)' }}>
                                        <img
                                            src={activeShot.dataUrl}
                                            alt={activeShot.label}
                                            style={{ width: '100%', maxHeight: 660, objectFit: 'contain', borderRadius: 'var(--radius-md)' }}
                                        />
                                    </div>
                                </div>
                            )}

                            <div className="card-layout" style={{ padding: 'var(--space-4)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                                    <div style={{ fontWeight: 700, fontSize: 'var(--font-size-sm)', color: 'var(--color-success)' }}>
                                        DESPUÉS — {activeProto.title}
                                    </div>
                                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Viewport: {viewport}</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'center', background: 'var(--bg-secondary)', padding: 14, borderRadius: 'var(--radius-lg)', border: '1px solid var(--border-color)', overflowX: 'auto' }}>
                                    <iframe
                                        key={`${activeProto.id}-${viewport}`}
                                        title={`Prototipo ${activeProto.title}`}
                                        srcDoc={enhancePrototypeResponsiveHtml(activeProto.htmlCode)}
                                        sandbox="allow-scripts allow-forms"
                                        style={{
                                            width: viewportWidth,
                                            maxWidth: '100%',
                                            height: viewport === 'mobile' ? 720 : 680,
                                            border: viewport === 'desktop' ? '1px solid var(--border-color)' : '8px solid #1e293b',
                                            borderRadius: viewport === 'mobile' ? 28 : viewport === 'tablet' ? 18 : 'var(--radius-md)',
                                            background: '#ffffff',
                                            boxShadow: viewport === 'desktop' ? 'none' : '0 12px 32px rgba(15, 23, 42, 0.25)',
                                            transition: 'width 0.25s ease',
                                        }}
                                    />
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Justificación IHC de cambios aplicados */}
                    <div className="card-layout" style={{ padding: 'var(--space-5)' }}>
                        <h3 style={{ margin: '0 0 12px', fontSize: 'var(--font-size-md)', fontWeight: 700 }}>
                            Justificación IHC de Mejoras Aplicadas en la Nueva Interfaz ({changes.length})
                        </h3>
                        {changes.length === 0 ? (
                            <p style={{ margin: 0, fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>Sin detalle de cambios registrado.</p>
                        ) : (
                            <div className="page-grid-2">
                                {changes.map((c, idx) => (
                                    <div key={idx} className="finding-card" style={{ padding: 'var(--space-4)' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                                            <CheckCircle2 size={15} style={{ color: 'var(--color-success)', flexShrink: 0 }} />
                                            <strong style={{ fontSize: 'var(--font-size-sm)' }}>{c.title}</strong>
                                        </div>
                                        <span className="finding-card-meta-pill finding-card-meta-pill--purple" style={{ marginBottom: 8, display: 'inline-block' }}>
                                            {c.methodOrHeuristic}
                                        </span>
                                        <p style={{ margin: '6px 0 4px', fontSize: 'var(--font-size-xs)', color: 'var(--text-secondary)' }}>
                                            <strong>Problema resuelto:</strong> {c.problemAddressed}
                                        </p>
                                        <p style={{ margin: 0, fontSize: 'var(--font-size-xs)', color: 'var(--text-primary)' }}>
                                            <strong>Impacto UX:</strong> {c.impact}
                                        </p>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    )
}
