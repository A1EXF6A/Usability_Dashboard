import { useEffect, useState } from 'react'
import { prototypesApi, interfaceEvaluationsApi } from '../api'
import { usePlan } from '../context/PlanContext'
import { useToast } from '../App'
import { extractErrorMessage } from '../hooks/useApiError'
import {
    Sparkles, Monitor, Tablet, Smartphone, Download, Copy, Code2,
    Columns2, Trash2, Wand2, CheckCircle2, RefreshCw, AlertTriangle, ExternalLink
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
    const [originalScreenshot, setOriginalScreenshot] = useState<string>('')
    const [loading, setLoading] = useState(true)
    const [generating, setGenerating] = useState(false)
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
            setOriginalScreenshot(evalRes.data?.screenshotBase64 || '')
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadData(activePlanId)
    }, [activePlanId])

    const activeProto = prototypes.find(p => p.id === selectedId) || prototypes[0] || null
    const isFallback = !!activeProto?.generationMode?.toLowerCase().includes('fallback')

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
                    : 'Analizando captura, evaluación IHC, hallazgos y backlog para construir el rediseño...',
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
        const blob = new Blob([activeProto.htmlCode], { type: 'text/html;charset=utf-8;' })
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
        const blob = new Blob([activeProto.htmlCode], { type: 'text/html;charset=utf-8;' })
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
                    <h2 className="page-header-title">Constructor de Interfaz Mejorada con IA</h2>
                    <p className="page-header-subtitle">
                        Reconstruye y mejora visual y funcionalmente la interfaz evaluada aplicando tus tareas, heurísticas de Nielsen, Gestalt, WCAG, hallazgos y Sprint Backlog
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
                        ? 'Pide mejoras específicas (ej: "Agrega botón para crear cliente en modal, mejora las tarjetas KPI y agrega filtro por estado")...'
                        : 'Instrucciones adicionales opcionales para el rediseño IA (ej: "Mantén la barra lateral y mejora la tabla de clientes")...'}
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
                    <p className="empty-state-subtitle" style={{ maxWidth: 540, margin: '8px auto 16px' }}>
                        Haz clic en <strong>"Generar Nueva Interfaz con IA"</strong> para que Gemini inspeccione tu captura original, tus tareas, evaluación Nielsen/Gestalt/SUS, hallazgos, acciones de mejora y Sprint Backlog, y construya el rediseño interactivo completo.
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
                            {/* Modos de visualización */}
                            <button onClick={() => setViewMode('after')} className={`btn btn-sm ${viewMode === 'after' ? 'btn-primary' : 'btn-secondary'}`}>
                                Después (Rediseño)
                            </button>
                            {originalScreenshot && (
                                <>
                                    <button onClick={() => setViewMode('before')} className={`btn btn-sm ${viewMode === 'before' ? 'btn-primary' : 'btn-secondary'}`}>
                                        Antes (Original)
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

                            {/* Viewport */}
                            <button onClick={() => setViewport('desktop')} className={`btn btn-sm ${viewport === 'desktop' ? 'btn-primary' : 'btn-secondary'}`} title="Vista Escritorio">
                                <Monitor size={14} />
                            </button>
                            <button onClick={() => setViewport('tablet')} className={`btn btn-sm ${viewport === 'tablet' ? 'btn-primary' : 'btn-secondary'}`} title="Vista Tablet">
                                <Tablet size={14} />
                            </button>
                            <button onClick={() => setViewport('mobile')} className={`btn btn-sm ${viewport === 'mobile' ? 'btn-primary' : 'btn-secondary'}`} title="Vista Móvil">
                                <Smartphone size={14} />
                            </button>

                            <button onClick={handleOpenFullScreen} className="btn btn-sm btn-secondary" title="Abrir en pantalla completa (nueva pestaña)">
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
                    ) : viewMode === 'before' && originalScreenshot ? (
                        <div className="card-layout" style={{ padding: 'var(--space-4)', display: 'flex', flexDirection: 'column', gap: 12 }}>
                            <div style={{ fontWeight: 700, fontSize: 'var(--font-size-sm)', color: 'var(--color-error)' }}>ANTES — Interfaz Original Evaluada</div>
                            <div style={{ background: 'var(--bg-secondary)', padding: 16, borderRadius: 'var(--radius-lg)', border: '1px solid var(--border-color)', textAlign: 'center' }}>
                                <img
                                    src={originalScreenshot}
                                    alt="Interfaz original"
                                    style={{ maxWidth: '100%', maxHeight: 680, objectFit: 'contain', borderRadius: 'var(--radius-md)' }}
                                />
                            </div>
                        </div>
                    ) : (
                        <div style={{
                            display: 'grid',
                            gridTemplateColumns: viewMode === 'compare' && originalScreenshot ? 'repeat(auto-fit, minmax(460px, 1fr))' : '1fr',
                            gap: 'var(--space-4)'
                        }}>
                            {viewMode === 'compare' && originalScreenshot && (
                                <div className="card-layout" style={{ padding: 'var(--space-4)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                                    <div style={{ fontWeight: 700, fontSize: 'var(--font-size-sm)', color: 'var(--color-error)' }}>ANTES — Interfaz Original Evaluada</div>
                                    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-secondary)', padding: 12, borderRadius: 'var(--radius-lg)', border: '1px solid var(--border-color)' }}>
                                        <img
                                            src={originalScreenshot}
                                            alt="Interfaz original"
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
                                <div style={{ display: 'flex', justifyContent: 'center', background: 'var(--bg-secondary)', padding: 10, borderRadius: 'var(--radius-lg)', border: '1px solid var(--border-color)', overflowX: 'auto' }}>
                                    <iframe
                                        title={`Prototipo ${activeProto.title}`}
                                        srcDoc={activeProto.htmlCode}
                                        sandbox="allow-scripts allow-forms"
                                        style={{
                                            width: viewportWidth,
                                            height: 680,
                                            border: '1px solid var(--border-color)',
                                            borderRadius: 'var(--radius-md)',
                                            background: '#ffffff',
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
