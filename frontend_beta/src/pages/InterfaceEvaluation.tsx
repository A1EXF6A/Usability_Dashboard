import { useEffect, useState } from 'react'
import { interfaceEvaluationsApi, findingsApi, improvementActionsApi } from '../api'
import { useToast } from '../App'
import { usePlan } from '../context/PlanContext'
import { extractErrorMessage } from '../hooks/useApiError'
import {
    Sparkles, Save, Upload, Image as ImageIcon, Code2, CheckCircle2,
    AlertTriangle, Layers, Users, Gauge, Plus, Trash2, ArrowRight, ArrowLeft, Wand2
} from 'lucide-react'

export interface CriterionItem {
    id: string
    name: string
    score: number // 0..4 (Escala de severidad de Nielsen)
    compliant: boolean
    evidence: string
    recommendation: string
}

interface JourneyStep {
    stage: string
    action: string
    emotion: string
    painPoint: string
    opportunity: string
}

interface DcuData {
    persona: {
        name: string
        age: string
        role: string
        goals: string
        frustrations: string
        context: string
    }
    scenario: string
    userFlow: string
    journeyMap: JourneyStep[]
}

interface SusData {
    answers: number[]
    score: number
    grade: string
}

interface SuggestedFinding {
    description: string
    severity: string
    priority: string
    category: string
    tool: string
    frequency: string
    recommendation: string
}

const DEFAULT_HEURISTICS: CriterionItem[] = [
    { id: 'H1', name: 'Visibilidad del estado del sistema', score: 0, compliant: true, evidence: '', recommendation: '' },
    { id: 'H2', name: 'Correspondencia entre el sistema y el mundo real', score: 0, compliant: true, evidence: '', recommendation: '' },
    { id: 'H3', name: 'Control y libertad del usuario', score: 0, compliant: true, evidence: '', recommendation: '' },
    { id: 'H4', name: 'Consistencia y estándares', score: 0, compliant: true, evidence: '', recommendation: '' },
    { id: 'H5', name: 'Prevención de errores', score: 0, compliant: true, evidence: '', recommendation: '' },
    { id: 'H6', name: 'Reconocimiento antes que recuerdo', score: 0, compliant: true, evidence: '', recommendation: '' },
    { id: 'H7', name: 'Flexibilidad y eficiencia de uso', score: 0, compliant: true, evidence: '', recommendation: '' },
    { id: 'H8', name: 'Diseño estético y minimalista', score: 0, compliant: true, evidence: '', recommendation: '' },
    { id: 'H9', name: 'Ayudar a reconocer, diagnosticar y recuperarse de errores', score: 0, compliant: true, evidence: '', recommendation: '' },
    { id: 'H10', name: 'Ayuda y documentación', score: 0, compliant: true, evidence: '', recommendation: '' },
]

const DEFAULT_GESTALT: CriterionItem[] = [
    { id: 'G1', name: 'Proximidad', score: 0, compliant: true, evidence: '', recommendation: '' },
    { id: 'G2', name: 'Similitud', score: 0, compliant: true, evidence: '', recommendation: '' },
    { id: 'G3', name: 'Continuidad', score: 0, compliant: true, evidence: '', recommendation: '' },
    { id: 'G4', name: 'Cierre', score: 0, compliant: true, evidence: '', recommendation: '' },
    { id: 'G5', name: 'Figura-Fondo', score: 0, compliant: true, evidence: '', recommendation: '' },
    { id: 'G6', name: 'Región Común', score: 0, compliant: true, evidence: '', recommendation: '' },
]

const DEFAULT_DCU: DcuData = {
    persona: { name: '', age: '', role: '', goals: '', frustrations: '', context: '' },
    scenario: '',
    userFlow: '',
    journeyMap: [
        { stage: 'Descubrimiento', action: '', emotion: 'Neutral', painPoint: '', opportunity: '' },
        { stage: 'Interacción', action: '', emotion: 'Frustrado', painPoint: '', opportunity: '' },
        { stage: 'Finalización', action: '', emotion: 'Satisfecho', painPoint: '', opportunity: '' },
    ],
}

const SUS_QUESTIONS = [
    'Creo que me gustaría usar este sistema con frecuencia.',
    'Encontré el sistema innecesariamente complejo.',
    'Pensé que el sistema era fácil de usar.',
    'Creo que necesitaría el apoyo de una persona técnica para poder usar este sistema.',
    'Encontré que las diversas funciones de este sistema estaban bien integradas.',
    'Pensé que había demasiada inconsistencia en este sistema.',
    'Imagino que la mayoría de las personas aprenderían a usar este sistema muy rápidamente.',
    'Encontré el sistema muy incómodo de usar.',
    'Me sentí muy seguro usando el sistema.',
    'Necesité aprender muchas cosas antes de poder empezar a usar este sistema.',
]

const SEVERITY_LABELS: Record<number, { label: string; color: string }> = {
    0: { label: '0 - Sin problema', color: 'var(--color-success)' },
    1: { label: '1 - Cosmético', color: 'var(--color-primary)' },
    2: { label: '2 - Menor', color: 'var(--color-warning)' },
    3: { label: '3 - Mayor', color: '#ea580c' },
    4: { label: '4 - Catastrófico', color: 'var(--color-error)' },
}

function calcSus(answers: number[]): SusData {
    let total = 0
    answers.forEach((val, i) => {
        if (i % 2 === 0) total += (val - 1)
        else total += (5 - val)
    })
    const score = Math.round(total * 2.5 * 10) / 10
    const grade = score >= 85 ? 'A (Excelente)' : score >= 70 ? 'B (Bueno)' : score >= 55 ? 'C (Aceptable)' : score >= 40 ? 'D (Deficiente)' : 'F (Crítico)'
    return { answers, score, grade }
}

export default function InterfaceEvaluation() {
    const { activePlanId, activePlan, isReadOnly, refreshGates } = usePlan()
    const { addToast } = useToast()

    const [activeTab, setActiveTab] = useState<'interface' | 'heuristics' | 'gestalt' | 'dcu' | 'sus'>('interface')
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [analyzing, setAnalyzing] = useState(false)
    const [importingFindings, setImportingFindings] = useState(false)

    const [targetUrl, setTargetUrl] = useState('')
    const [interfaceNotes, setInterfaceNotes] = useState('')
    const [originalHtml, setOriginalHtml] = useState('')
    const [screenshotBase64, setScreenshotBase64] = useState('')
    const [screenshotMimeType, setScreenshotMimeType] = useState('')
    const [aiSummary, setAiSummary] = useState('')
    const [generationMode, setGenerationMode] = useState('')

    const [heuristics, setHeuristics] = useState<CriterionItem[]>(DEFAULT_HEURISTICS)
    const [gestalt, setGestalt] = useState<CriterionItem[]>(DEFAULT_GESTALT)
    const [dcu, setDcu] = useState<DcuData>(DEFAULT_DCU)
    const [sus, setSus] = useState<SusData>(() => calcSus(Array(10).fill(3)))
    const [suggestedFindings, setSuggestedFindings] = useState<SuggestedFinding[]>([])

    useEffect(() => {
        if (!activePlanId) { setLoading(false); return }
        setLoading(true)
        interfaceEvaluationsApi.getByPlan(activePlanId)
            .then(res => {
                const d = res.data
                setTargetUrl(d.targetUrl || '')
                setInterfaceNotes(d.interfaceNotes || '')
                setOriginalHtml(d.originalHtml || '')
                setScreenshotBase64(d.screenshotBase64 || '')
                setScreenshotMimeType(d.screenshotMimeType || '')
                setAiSummary(d.aiSummary || '')
                try {
                    const h = JSON.parse(d.heuristicsJson || '[]')
                    setHeuristics(Array.isArray(h) && h.length > 0 ? h : DEFAULT_HEURISTICS)
                } catch { setHeuristics(DEFAULT_HEURISTICS) }
                try {
                    const g = JSON.parse(d.gestaltJson || '[]')
                    setGestalt(Array.isArray(g) && g.length > 0 ? g : DEFAULT_GESTALT)
                } catch { setGestalt(DEFAULT_GESTALT) }
                try {
                    const dc = JSON.parse(d.dcuJson || '{}')
                    setDcu(dc && dc.persona ? dc : DEFAULT_DCU)
                } catch { setDcu(DEFAULT_DCU) }
                try {
                    const s = JSON.parse(d.susJson || '{}')
                    setSus(s && Array.isArray(s.answers) && s.answers.length === 10 ? calcSus(s.answers) : calcSus(Array(10).fill(3)))
                } catch { setSus(calcSus(Array(10).fill(3))) }
            })
            .catch(() => {
                setTargetUrl('')
                setInterfaceNotes('')
                setOriginalHtml('')
                setScreenshotBase64('')
                setScreenshotMimeType('')
                setAiSummary('')
                setHeuristics(DEFAULT_HEURISTICS)
                setGestalt(DEFAULT_GESTALT)
                setDcu(DEFAULT_DCU)
                setSus(calcSus(Array(10).fill(3)))
            })
            .finally(() => setLoading(false))
    }, [activePlanId])

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (!file) return
        if (file.size > 4 * 1024 * 1024) {
            addToast('La imagen supera 4MB. Usa una captura más ligera.', 'error')
            return
        }
        const reader = new FileReader()
        reader.onload = () => {
            setScreenshotBase64(String(reader.result || ''))
            setScreenshotMimeType(file.type || 'image/png')
            addToast('Captura de interfaz cargada correctamente', 'success')
        }
        reader.readAsDataURL(file)
    }

    const handleSave = async (overrides?: { heuristics?: CriterionItem[]; gestalt?: CriterionItem[]; aiSummary?: string }) => {
        if (!activePlanId) return
        setSaving(true)
        try {
            await interfaceEvaluationsApi.save(activePlanId, {
                targetUrl,
                interfaceNotes,
                originalHtml,
                screenshotBase64,
                screenshotMimeType,
                heuristicsJson: JSON.stringify(overrides?.heuristics ?? heuristics),
                gestaltJson: JSON.stringify(overrides?.gestalt ?? gestalt),
                dcuJson: JSON.stringify(dcu),
                susJson: JSON.stringify(sus),
                aiSummary: overrides?.aiSummary ?? aiSummary,
            })
            addToast('Evaluación IHC guardada correctamente', 'success')
            refreshGates()
        } catch (err) {
            addToast(extractErrorMessage(err, 'Error al guardar la evaluación'), 'error')
        } finally {
            setSaving(false)
        }
    }

    const handleAnalyzeWithAi = async () => {
        if (!activePlanId) return
        setAnalyzing(true)
        try {
            addToast('Analizando interfaz con Heurísticas de Nielsen, Gestalt y WCAG...', 'success')
            const res = await interfaceEvaluationsApi.analyze(activePlanId, {
                targetUrl,
                interfaceNotes,
                originalHtml,
                screenshotBase64,
                screenshotMimeType,
            })
            const data = res.data
            const parsedH = JSON.parse(data.heuristicsJson || '[]')
            const parsedG = JSON.parse(data.gestaltJson || '[]')
            const parsedF = JSON.parse(data.suggestedFindingsJson || '[]')

            if (Array.isArray(parsedH) && parsedH.length > 0) setHeuristics(parsedH)
            if (Array.isArray(parsedG) && parsedG.length > 0) setGestalt(parsedG)
            if (Array.isArray(parsedF)) setSuggestedFindings(parsedF)
            setAiSummary(data.summary || '')
            setGenerationMode(data.generationMode || '')

            await handleSave({
                heuristics: Array.isArray(parsedH) && parsedH.length > 0 ? parsedH : heuristics,
                gestalt: Array.isArray(parsedG) && parsedG.length > 0 ? parsedG : gestalt,
                aiSummary: data.summary || '',
            })
            addToast(`Análisis completado (${data.generationMode})`, 'success')
        } catch (err) {
            addToast(extractErrorMessage(err, 'Error al analizar la interfaz con IA'), 'error')
        } finally {
            setAnalyzing(false)
        }
    }

    const handleImportSuggestedFindings = async () => {
        if (!activePlanId || suggestedFindings.length === 0) return
        setImportingFindings(true)
        try {
            for (const f of suggestedFindings) {
                const createdFinding = await findingsApi.create({
                    testPlanId: activePlanId,
                    description: f.description,
                    severity: f.severity || 'Medium',
                    priority: f.priority || 'Medium',
                    category: f.category || 'Heurísticas de Nielsen',
                    tool: f.tool || 'Observación manual',
                    frequency: f.frequency || 'Evaluación experta',
                    recommendation: f.recommendation || '',
                })
                const findingId = createdFinding.data?.id
                if (findingId && f.recommendation) {
                    await improvementActionsApi.create({
                        findingId,
                        description: f.recommendation,
                        priority: f.priority || 'Medium',
                    })
                }
            }
            addToast(`¡${suggestedFindings.length} hallazgos y acciones de mejora agregados al plan!`, 'success')
            setSuggestedFindings([])
            refreshGates()
        } catch (err) {
            addToast(extractErrorMessage(err, 'Error al importar hallazgos'), 'error')
        } finally {
            setImportingFindings(false)
        }
    }

    const updateCriterion = (list: CriterionItem[], setList: (v: CriterionItem[]) => void, idx: number, field: keyof CriterionItem, value: any) => {
        const next = [...list]
        next[idx] = { ...next[idx], [field]: value }
        if (field === 'score') {
            next[idx].compliant = Number(value) <= 1
        }
        setList(next)
    }

    const heuristicsCompliance = Math.round((heuristics.filter(h => h.score <= 1).length / heuristics.length) * 100)
    const gestaltCompliance = Math.round((gestalt.filter(g => g.score <= 1).length / gestalt.length) * 100)

    if (loading) {
        return (
            <div className="dashboard-loader">
                <div className="dashboard-spinner" aria-label="Cargando..." />
            </div>
        )
    }

    return (
        <div className="page-container">
            <div className="page-header">
                <div>
                    <h2 className="page-header-title">Evaluación de Interfaz (Métodos IHC)</h2>
                    <p className="page-header-subtitle">
                        Evalúa la interfaz objetivo con las 10 Heurísticas de Nielsen, Leyes de Gestalt, DCU (Persona / Journey) y escala SUS
                    </p>
                </div>
                <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                    <button
                        onClick={handleAnalyzeWithAi}
                        disabled={!activePlanId || isReadOnly || analyzing}
                        className="btn btn-secondary"
                        style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}
                    >
                        <Wand2 size={16} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
                        {analyzing ? 'Analizando con IA...' : 'Analizar Interfaz con IA'}
                    </button>
                    <button
                        onClick={() => handleSave()}
                        disabled={!activePlanId || isReadOnly || saving}
                        className="btn btn-primary"
                    >
                        <Save size={16} aria-hidden="true" />
                        {saving ? 'Guardando...' : 'Guardar Evaluación'}
                    </button>
                </div>
            </div>

            {isReadOnly && activePlan && (
                <div className="readonly-banner" role="status">
                    <AlertTriangle size={16} className="flex-shrink-0" aria-hidden="true" />
                    <span>El plan "<strong>{activePlan.projectName}</strong>" está en modo solo lectura.</span>
                </div>
            )}

            {/* KPIs rápidos de los métodos */}
            <div className="dashboard-kpi-row">
                <div className="kpi-card">
                    <div className="kpi-card-icon-container" style={{ background: 'var(--color-primary-light)' }}>
                        <CheckCircle2 size={20} style={{ color: 'var(--color-primary)' }} />
                    </div>
                    <div className="kpi-card-content">
                        <div className="kpi-card-value" style={{ color: 'var(--color-primary)' }}>{heuristicsCompliance}%</div>
                        <div className="kpi-card-label">Heurísticas de Nielsen</div>
                    </div>
                </div>
                <div className="kpi-card">
                    <div className="kpi-card-icon-container" style={{ background: 'var(--color-success-light)' }}>
                        <Layers size={20} style={{ color: 'var(--color-success)' }} />
                    </div>
                    <div className="kpi-card-content">
                        <div className="kpi-card-value" style={{ color: 'var(--color-success)' }}>{gestaltCompliance}%</div>
                        <div className="kpi-card-label">Leyes de Gestalt</div>
                    </div>
                </div>
                <div className="kpi-card">
                    <div className="kpi-card-icon-container" style={{ background: 'var(--color-warning-light)' }}>
                        <Gauge size={20} style={{ color: 'var(--color-warning)' }} />
                    </div>
                    <div className="kpi-card-content">
                        <div className="kpi-card-value" style={{ color: 'var(--color-warning)' }}>{sus.score}/100</div>
                        <div className="kpi-card-label">Puntaje SUS ({sus.grade})</div>
                    </div>
                </div>
                <div className="kpi-card">
                    <div className="kpi-card-icon-container" style={{ background: 'rgba(139,92,246,0.12)' }}>
                        <ImageIcon size={20} style={{ color: '#7c3aed' }} />
                    </div>
                    <div className="kpi-card-content">
                        <div className="kpi-card-value" style={{ color: '#7c3aed' }}>{screenshotBase64 ? 'Sí' : 'No'}</div>
                        <div className="kpi-card-label">Captura Cargada</div>
                    </div>
                </div>
            </div>

            {/* Tabs */}
            <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }} role="tablist">
                {[
                    { id: 'interface', label: '1. Interfaz y Análisis IA', icon: ImageIcon },
                    { id: 'heuristics', label: '2. 10 Heurísticas de Nielsen', icon: CheckCircle2 },
                    { id: 'gestalt', label: '3. Leyes de Gestalt', icon: Layers },
                    { id: 'dcu', label: '4. DCU (Persona / Journey)', icon: Users },
                    { id: 'sus', label: '5. Cuestionario SUS', icon: Gauge },
                ].map(tab => (
                    <button
                        key={tab.id}
                        role="tab"
                        aria-selected={activeTab === tab.id}
                        onClick={() => setActiveTab(tab.id as any)}
                        className={`tab-pill ${activeTab === tab.id ? 'is-active' : ''}`}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                    >
                        <tab.icon size={14} aria-hidden="true" />
                        {tab.label}
                    </button>
                ))}
            </div>

            {/* TAB 1: INTERFAZ OBJETIVO + ANÁLISIS IA */}
            {activeTab === 'interface' && (
                <div style={{ display: 'grid', gap: 'var(--space-5)' }}>
                    <div className="card-layout" style={{ padding: 'var(--space-5)', display: 'grid', gap: 'var(--space-4)' }}>
                        <h3 style={{ margin: 0, fontSize: 'var(--font-size-md)', fontWeight: 700 }}>Interfaz Original a Evaluar</h3>
                        <div className="form-grid-2">
                            <div>
                                <label htmlFor="targetUrl" className="form-label">URL de referencia (opcional)</label>
                                <input
                                    id="targetUrl"
                                    value={targetUrl}
                                    onChange={e => setTargetUrl(e.target.value)}
                                    className="form-input"
                                    placeholder="https://ejemplo.com/modulo"
                                    disabled={isReadOnly}
                                />
                            </div>
                            <div>
                                <label htmlFor="screenshotInput" className="form-label">Subir captura de pantalla (PNG / JPG / WEBP)</label>
                                <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center' }}>
                                    <label
                                        htmlFor="screenshotInput"
                                        className="btn btn-secondary"
                                        style={{ cursor: isReadOnly ? 'not-allowed' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                                    >
                                        <Upload size={15} /> {screenshotBase64 ? 'Cambiar captura' : 'Subir imagen'}
                                    </label>
                                    <input
                                        id="screenshotInput"
                                        type="file"
                                        accept="image/png,image/jpeg,image/webp"
                                        onChange={handleFileUpload}
                                        disabled={isReadOnly}
                                        style={{ display: 'none' }}
                                    />
                                    {screenshotBase64 && !isReadOnly && (
                                        <button type="button" onClick={() => { setScreenshotBase64(''); setScreenshotMimeType('') }} className="btn btn-danger btn-sm">
                                            Quitar
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>

                        {screenshotBase64 && (
                            <div style={{ border: '1px solid var(--border-color)', borderRadius: 'var(--radius-lg)', padding: 'var(--space-3)', background: 'var(--bg-secondary)' }}>
                                <p className="form-label" style={{ marginBottom: 'var(--space-2)' }}>Vista previa de la interfaz original</p>
                                <img
                                    src={screenshotBase64}
                                    alt="Captura de la interfaz a evaluar"
                                    style={{ maxHeight: 340, maxWidth: '100%', objectFit: 'contain', borderRadius: 'var(--radius-md)', display: 'block', margin: '0 auto' }}
                                />
                            </div>
                        )}

                        <div>
                            <label htmlFor="interfaceNotes" className="form-label">Contexto / Problemas percibidos en la interfaz</label>
                            <textarea
                                id="interfaceNotes"
                                value={interfaceNotes}
                                onChange={e => setInterfaceNotes(e.target.value)}
                                className="form-input"
                                rows={3}
                                placeholder="Describe qué hace esta pantalla, qué problemas han reportado los usuarios o qué flujo quieres evaluar..."
                                disabled={isReadOnly}
                            />
                        </div>

                        <div>
                            <label htmlFor="originalHtml" className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <Code2 size={14} /> Código HTML / CSS original (opcional — mejora la precisión del análisis y del rediseño IA)
                            </label>
                            <textarea
                                id="originalHtml"
                                value={originalHtml}
                                onChange={e => setOriginalHtml(e.target.value)}
                                className="form-input"
                                rows={5}
                                style={{ fontFamily: 'monospace', fontSize: 12 }}
                                placeholder="Pega aquí el HTML/CSS actual de la pantalla si lo tienes..."
                                disabled={isReadOnly}
                            />
                        </div>
                    </div>

                    {aiSummary && (
                        <div className="card-layout" style={{ padding: 'var(--space-5)', borderLeft: '4px solid var(--color-primary)' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 'var(--space-2)', flexWrap: 'wrap', gap: 8 }}>
                                <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--color-primary)' }}>
                                    <Sparkles size={16} /> Diagnóstico Ejecutivo de IA
                                </strong>
                                {generationMode && <span className="badge badge-enprogreso">{generationMode}</span>}
                            </div>
                            <p style={{ margin: 0, fontSize: 'var(--font-size-sm)', lineHeight: 1.6, color: 'var(--text-primary)' }}>{aiSummary}</p>
                        </div>
                    )}

                    {suggestedFindings.length > 0 && (
                        <div className="card-layout" style={{ padding: 'var(--space-5)', display: 'grid', gap: 'var(--space-4)' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                                <div>
                                    <h3 style={{ margin: 0, fontSize: 'var(--font-size-md)', fontWeight: 700 }}>
                                        Hallazgos y Mejoras Detectados por IA ({suggestedFindings.length})
                                    </h3>
                                    <p style={{ margin: 0, fontSize: 'var(--font-size-xs)', color: 'var(--text-secondary)' }}>
                                        Puedes insertarlos automáticamente en los módulos de Hallazgos y Acciones de Mejora del plan.
                                    </p>
                                </div>
                                <button
                                    onClick={handleImportSuggestedFindings}
                                    disabled={importingFindings || isReadOnly}
                                    className="btn btn-primary"
                                >
                                    <Plus size={16} /> {importingFindings ? 'Insertando...' : 'Insertar Hallazgos y Mejoras al Plan'}
                                </button>
                            </div>
                            <div className="page-grid-2">
                                {suggestedFindings.map((f, idx) => (
                                    <div key={idx} className="finding-card" style={{ padding: 'var(--space-4)' }}>
                                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                                            <span className="finding-card-meta-pill finding-card-meta-pill--blue">{f.category}</span>
                                            <span className="finding-card-meta-pill finding-card-meta-pill--purple">{f.tool}</span>
                                            <span className="badge badge-alta">{f.severity}</span>
                                        </div>
                                        <p style={{ fontWeight: 600, fontSize: 'var(--font-size-sm)', margin: '0 0 8px' }}>{f.description}</p>
                                        <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-secondary)', display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                                            <ArrowRight size={14} style={{ color: 'var(--color-primary)', flexShrink: 0, marginTop: 2 }} />
                                            <span>{f.recommendation}</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* TAB 2: 10 HEURÍSTICAS DE NIELSEN */}
            {activeTab === 'heuristics' && (
                <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
                    {heuristics.map((h, idx) => (
                        <div key={h.id} className="card-layout" style={{ padding: 'var(--space-4)', display: 'grid', gap: 'var(--space-3)' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                    <span className="badge badge-enprogreso" style={{ fontWeight: 700 }}>{h.id}</span>
                                    <strong style={{ fontSize: 'var(--font-size-sm)' }}>{h.name}</strong>
                                </div>
                                <select
                                    value={h.score}
                                    onChange={e => updateCriterion(heuristics, setHeuristics, idx, 'score', Number(e.target.value))}
                                    className="form-input"
                                    style={{ width: 'auto', minWidth: 190, color: SEVERITY_LABELS[h.score]?.color, fontWeight: 600 }}
                                    disabled={isReadOnly}
                                >
                                    {[0, 1, 2, 3, 4].map(n => (
                                        <option key={n} value={n}>{SEVERITY_LABELS[n].label}</option>
                                    ))}
                                </select>
                            </div>
                            <div className="form-grid-2">
                                <div>
                                    <label className="form-label">Evidencia / Problema observado</label>
                                    <textarea
                                        value={h.evidence}
                                        onChange={e => updateCriterion(heuristics, setHeuristics, idx, 'evidence', e.target.value)}
                                        className="form-input"
                                        rows={2}
                                        placeholder="¿Qué ocurre en la interfaz respecto a esta heurística?"
                                        disabled={isReadOnly}
                                    />
                                </div>
                                <div>
                                    <label className="form-label">Mejora recomendada</label>
                                    <textarea
                                        value={h.recommendation}
                                        onChange={e => updateCriterion(heuristics, setHeuristics, idx, 'recommendation', e.target.value)}
                                        className="form-input"
                                        rows={2}
                                        placeholder="¿Cómo debe rediseñarse para cumplirla?"
                                        disabled={isReadOnly}
                                    />
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* TAB 3: LEYES DE GESTALT */}
            {activeTab === 'gestalt' && (
                <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
                    {gestalt.map((g, idx) => (
                        <div key={g.id} className="card-layout" style={{ padding: 'var(--space-4)', display: 'grid', gap: 'var(--space-3)' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                    <span className="badge badge-completada" style={{ fontWeight: 700 }}>{g.id}</span>
                                    <strong style={{ fontSize: 'var(--font-size-sm)' }}>Ley de {g.name}</strong>
                                </div>
                                <select
                                    value={g.score}
                                    onChange={e => updateCriterion(gestalt, setGestalt, idx, 'score', Number(e.target.value))}
                                    className="form-input"
                                    style={{ width: 'auto', minWidth: 190, color: SEVERITY_LABELS[g.score]?.color, fontWeight: 600 }}
                                    disabled={isReadOnly}
                                >
                                    {[0, 1, 2, 3, 4].map(n => (
                                        <option key={n} value={n}>{SEVERITY_LABELS[n].label}</option>
                                    ))}
                                </select>
                            </div>
                            <div className="form-grid-2">
                                <div>
                                    <label className="form-label">Evidencia visual</label>
                                    <textarea
                                        value={g.evidence}
                                        onChange={e => updateCriterion(gestalt, setGestalt, idx, 'evidence', e.target.value)}
                                        className="form-input"
                                        rows={2}
                                        placeholder="Análisis visual de este principio de Gestalt..."
                                        disabled={isReadOnly}
                                    />
                                </div>
                                <div>
                                    <label className="form-label">Mejora de diseño visual</label>
                                    <textarea
                                        value={g.recommendation}
                                        onChange={e => updateCriterion(gestalt, setGestalt, idx, 'recommendation', e.target.value)}
                                        className="form-input"
                                        rows={2}
                                        placeholder="Cambio visual concreto para mejorar la percepción..."
                                        disabled={isReadOnly}
                                    />
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* TAB 4: DCU (PERSONA, ESCENARIO, USER FLOW, JOURNEY MAP) */}
            {activeTab === 'dcu' && (
                <div style={{ display: 'grid', gap: 'var(--space-5)' }}>
                    <div className="card-layout" style={{ padding: 'var(--space-5)', display: 'grid', gap: 'var(--space-4)' }}>
                        <h3 style={{ margin: 0, fontSize: 'var(--font-size-md)', fontWeight: 700 }}>User Persona</h3>
                        <div className="form-grid-3">
                            <div>
                                <label className="form-label">Nombre de la Persona</label>
                                <input value={dcu.persona.name} onChange={e => setDcu({ ...dcu, persona: { ...dcu.persona, name: e.target.value } })} className="form-input" placeholder="Ej: Ana Torres" disabled={isReadOnly} />
                            </div>
                            <div>
                                <label className="form-label">Edad</label>
                                <input value={dcu.persona.age} onChange={e => setDcu({ ...dcu, persona: { ...dcu.persona, age: e.target.value } })} className="form-input" placeholder="Ej: 22 años" disabled={isReadOnly} />
                            </div>
                            <div>
                                <label className="form-label">Rol / Ocupación</label>
                                <input value={dcu.persona.role} onChange={e => setDcu({ ...dcu, persona: { ...dcu.persona, role: e.target.value } })} className="form-input" placeholder="Ej: Estudiante universitario" disabled={isReadOnly} />
                            </div>
                        </div>
                        <div className="form-grid-2">
                            <div>
                                <label className="form-label">Objetivos principales</label>
                                <textarea value={dcu.persona.goals} onChange={e => setDcu({ ...dcu, persona: { ...dcu.persona, goals: e.target.value } })} className="form-input" rows={2} disabled={isReadOnly} />
                            </div>
                            <div>
                                <label className="form-label">Frustraciones / Dolores</label>
                                <textarea value={dcu.persona.frustrations} onChange={e => setDcu({ ...dcu, persona: { ...dcu.persona, frustrations: e.target.value } })} className="form-input" rows={2} disabled={isReadOnly} />
                            </div>
                        </div>
                        <div className="form-grid-2">
                            <div>
                                <label className="form-label">Escenario de uso</label>
                                <textarea value={dcu.scenario} onChange={e => setDcu({ ...dcu, scenario: e.target.value })} className="form-input" rows={3} placeholder="Describe el contexto real en el que la persona usa el módulo..." disabled={isReadOnly} />
                            </div>
                            <div>
                                <label className="form-label">User Flow (Flujo de pasos)</label>
                                <textarea value={dcu.userFlow} onChange={e => setDcu({ ...dcu, userFlow: e.target.value })} className="form-input" rows={3} placeholder="Paso 1: Ingresa al módulo → Paso 2: Selecciona... → Paso 3: Confirma..." disabled={isReadOnly} />
                            </div>
                        </div>
                    </div>

                    <div className="card-layout" style={{ padding: 'var(--space-5)', display: 'grid', gap: 'var(--space-4)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <h3 style={{ margin: 0, fontSize: 'var(--font-size-md)', fontWeight: 700 }}>Customer / User Journey Map</h3>
                            {!isReadOnly && (
                                <button
                                    type="button"
                                    onClick={() => setDcu({ ...dcu, journeyMap: [...dcu.journeyMap, { stage: `Etapa ${dcu.journeyMap.length + 1}`, action: '', emotion: 'Neutral', painPoint: '', opportunity: '' }] })}
                                    className="btn btn-secondary btn-sm"
                                >
                                    <Plus size={14} /> Agregar Etapa
                                </button>
                            )}
                        </div>
                        <div style={{ overflowX: 'auto' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--font-size-xs)' }}>
                                <thead>
                                    <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left' }}>
                                        <th style={{ padding: 8 }}>Etapa</th>
                                        <th style={{ padding: 8 }}>Acción del usuario</th>
                                        <th style={{ padding: 8 }}>Emoción</th>
                                        <th style={{ padding: 8 }}>Punto de dolor</th>
                                        <th style={{ padding: 8 }}>Oportunidad de mejora</th>
                                        {!isReadOnly && <th style={{ padding: 8 }}></th>}
                                    </tr>
                                </thead>
                                <tbody>
                                    {dcu.journeyMap.map((step, i) => (
                                        <tr key={i} style={{ borderBottom: '1px solid var(--border-color)' }}>
                                            <td style={{ padding: 6 }}>
                                                <input value={step.stage} onChange={e => { const m = [...dcu.journeyMap]; m[i] = { ...m[i], stage: e.target.value }; setDcu({ ...dcu, journeyMap: m }) }} className="form-input" disabled={isReadOnly} />
                                            </td>
                                            <td style={{ padding: 6 }}>
                                                <input value={step.action} onChange={e => { const m = [...dcu.journeyMap]; m[i] = { ...m[i], action: e.target.value }; setDcu({ ...dcu, journeyMap: m }) }} className="form-input" disabled={isReadOnly} />
                                            </td>
                                            <td style={{ padding: 6 }}>
                                                <select value={step.emotion} onChange={e => { const m = [...dcu.journeyMap]; m[i] = { ...m[i], emotion: e.target.value }; setDcu({ ...dcu, journeyMap: m }) }} className="form-input" disabled={isReadOnly}>
                                                    <option value="Satisfecho">😊 Satisfecho</option>
                                                    <option value="Neutral">😐 Neutral</option>
                                                    <option value="Confundido">😕 Confundido</option>
                                                    <option value="Frustrado">😣 Frustrado</option>
                                                </select>
                                            </td>
                                            <td style={{ padding: 6 }}>
                                                <input value={step.painPoint} onChange={e => { const m = [...dcu.journeyMap]; m[i] = { ...m[i], painPoint: e.target.value }; setDcu({ ...dcu, journeyMap: m }) }} className="form-input" disabled={isReadOnly} />
                                            </td>
                                            <td style={{ padding: 6 }}>
                                                <input value={step.opportunity} onChange={e => { const m = [...dcu.journeyMap]; m[i] = { ...m[i], opportunity: e.target.value }; setDcu({ ...dcu, journeyMap: m }) }} className="form-input" disabled={isReadOnly} />
                                            </td>
                                            {!isReadOnly && (
                                                <td style={{ padding: 6 }}>
                                                    <button type="button" onClick={() => setDcu({ ...dcu, journeyMap: dcu.journeyMap.filter((_, idx) => idx !== i) })} className="btn btn-danger btn-sm">
                                                        <Trash2 size={12} />
                                                    </button>
                                                </td>
                                            )}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {/* TAB 5: CUESTIONARIO SUS */}
            {activeTab === 'sus' && (
                <div className="card-layout" style={{ padding: 'var(--space-5)', display: 'grid', gap: 'var(--space-4)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                        <div>
                            <h3 style={{ margin: 0, fontSize: 'var(--font-size-md)', fontWeight: 700 }}>System Usability Scale (SUS)</h3>
                            <p style={{ margin: 0, fontSize: 'var(--font-size-xs)', color: 'var(--text-secondary)' }}>
                                Califica del 1 (Totalmente en desacuerdo) al 5 (Totalmente de acuerdo). El promedio industrial de referencia es 68/100.
                            </p>
                        </div>
                        <div style={{ padding: '10px 18px', borderRadius: 'var(--radius-xl)', background: 'var(--color-primary-light)', color: 'var(--color-primary)', fontWeight: 800, fontSize: 18 }}>
                            SUS: {sus.score} / 100 · {sus.grade}
                        </div>
                    </div>

                    <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
                        {SUS_QUESTIONS.map((q, idx) => (
                            <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, padding: '10px 12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)', flexWrap: 'wrap' }}>
                                <span style={{ fontSize: 'var(--font-size-sm)', flex: 1, minWidth: 260 }}>
                                    <strong>{idx + 1}.</strong> {q}
                                </span>
                                <div style={{ display: 'flex', gap: 6 }}>
                                    {[1, 2, 3, 4, 5].map(val => (
                                        <button
                                            key={val}
                                            type="button"
                                            disabled={isReadOnly}
                                            onClick={() => {
                                                const next = [...sus.answers]
                                                next[idx] = val
                                                setSus(calcSus(next))
                                            }}
                                            className={`btn btn-sm ${sus.answers[idx] === val ? 'btn-primary' : 'btn-secondary'}`}
                                            style={{ minWidth: 36 }}
                                        >
                                            {val}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Barra de navegación entre etapas */}
            {(() => {
                const orderedTabs: { id: 'interface' | 'heuristics' | 'gestalt' | 'dcu' | 'sus'; short: string }[] = [
                    { id: 'interface', short: '1. Interfaz y Análisis IA' },
                    { id: 'heuristics', short: '2. 10 Heurísticas' },
                    { id: 'gestalt', short: '3. Leyes de Gestalt' },
                    { id: 'dcu', short: '4. DCU (Persona / Journey)' },
                    { id: 'sus', short: '5. Cuestionario SUS' },
                ]
                const currentIdx = orderedTabs.findIndex(t => t.id === activeTab)
                const prevTab = currentIdx > 0 ? orderedTabs[currentIdx - 1] : null
                const nextTab = currentIdx < orderedTabs.length - 1 ? orderedTabs[currentIdx + 1] : null

                const goToTab = (id: 'interface' | 'heuristics' | 'gestalt' | 'dcu' | 'sus') => {
                    setActiveTab(id)
                    const contentEl = document.querySelector('.layout-content')
                    if (contentEl) contentEl.scrollTo({ top: 0, behavior: 'smooth' })
                    else window.scrollTo({ top: 0, behavior: 'smooth' })
                }

                return (
                    <div
                        className="card-layout"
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
                            {prevTab ? `Anterior: ${prevTab.short}` : 'Primera etapa'}
                        </button>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <span style={{ fontSize: 'var(--font-size-xs)', fontWeight: 700, color: 'var(--text-secondary)' }}>
                                Etapa {currentIdx + 1} de {orderedTabs.length}
                            </span>
                            <div style={{ display: 'flex', gap: 6 }}>
                                {orderedTabs.map((t, i) => (
                                    <button
                                        key={t.id}
                                        type="button"
                                        onClick={() => goToTab(t.id)}
                                        title={t.short}
                                        aria-label={`Ir a ${t.short}`}
                                        style={{
                                            width: i === currentIdx ? 22 : 8,
                                            height: 8,
                                            borderRadius: 999,
                                            border: 'none',
                                            cursor: 'pointer',
                                            background: i === currentIdx ? 'var(--color-primary)' : 'var(--border-color)',
                                            transition: 'all 0.2s ease',
                                            padding: 0
                                        }}
                                    />
                                ))}
                            </div>
                        </div>

                        {nextTab ? (
                            <button
                                type="button"
                                onClick={() => goToTab(nextTab.id)}
                                className="btn btn-primary"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                            >
                                Siguiente: {nextTab.short}
                                <ArrowRight size={16} aria-hidden="true" />
                            </button>
                        ) : (
                            <button
                                type="button"
                                onClick={() => handleSave()}
                                disabled={!activePlanId || isReadOnly || saving}
                                className="btn btn-primary"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                            >
                                <Save size={16} aria-hidden="true" />
                                {saving ? 'Guardando...' : 'Finalizar y Guardar Evaluación'}
                            </button>
                        )}
                    </div>
                )
            })()}
        </div>
    )
}
