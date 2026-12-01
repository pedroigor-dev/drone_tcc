import type { Detection, MissionData } from '../types'
import { num } from './report'

export type TourStepKind = 'intro' | 'detection' | 'closing'
export type TourStep = { key: string; kind: TourStepKind; detectionId: string | null }

const riskScore = (d: Detection) => d.risk?.score ?? Math.round(d.confidence * 100)

export function tourOrder(detections: Detection[]) {
  return detections.filter((d) => d.status !== 'descartada').sort((a, b) => riskScore(b) - riskScore(a))
}

export function buildTour(detections: Detection[]): TourStep[] {
  const ordered = tourOrder(detections)
  return [
    { key: 'intro', kind: 'intro', detectionId: null },
    ...ordered.map((d) => ({ key: `det-${d.id}`, kind: 'detection' as const, detectionId: d.id })),
    { key: 'closing', kind: 'closing', detectionId: null },
  ]
}

function widthText(d: Detection) {
  const a = d.analysis
  if (!a) return 'sem medição de abertura'
  return a.resolved ? `abertura de ${num(a.widthMm)} mm, com incerteza de ±${num(a.widthUncertaintyMm)} mm` : `abertura abaixo da resolução da câmera, de cerca de ${num(a.resolutionMm)} mm por pixel`
}

function lengthCm(d: Detection) {
  const a = d.analysis
  const length = a ? Math.max(a.lengthM, d.sizeM.height, d.sizeM.width) : d.sizeM.diagonal
  return Math.round(length * 100)
}

export function describeDetection(d: Detection, position: number, total: number) {
  const a = d.analysis
  const opening = position === 0 ? 'Começamos pela ocorrência mais crítica' : position === total - 1 ? 'Por último' : 'Seguimos para a próxima'
  const parts = [`${opening}, a ${d.id}.`]
  if (a) parts.push(`Ela tem ${widthText(d)}, o que a classifica como ${a.category}. É ${a.orientation}, com cerca de ${lengthCm(d)} centímetros de extensão, padrão associado a ${a.probableCause.toLowerCase()}.`)
  else parts.push(`Ela tem cerca de ${lengthCm(d)} centímetros de extensão.`)
  if (d.risk) parts.push(`O risco de evolução é ${d.risk.level}, ${d.risk.score} de 100.`)
  if (d.history) parts.push(d.history.grew ? `Comparada à missão anterior, ela cresceu ${num(d.history.deltaWidthMm, 2)} milímetros, então é considerada ativa.` : 'Comparada à missão anterior, não houve crescimento mensurável.')
  parts.push(`A detecção aparece em ${d.observations} quadros, com confiança de ${num(d.confidence * 100)}%.`)
  return parts.join(' ')
}

export function rulesNarration(step: TourStep, data: MissionData) {
  const ordered = tourOrder(data.detections)
  if (step.kind === 'intro') {
    const area = data.telemetry.coveredAreaM2
    const counts = ordered.reduce<Record<string, number>>((acc, d) => { const key = d.analysis?.category ?? 'pendente'; acc[key] = (acc[key] ?? 0) + 1; return acc }, {})
    const summary = Object.entries(counts).map(([k, v]) => `${v} ${k}${v > 1 ? 's' : ''}`).join(', ')
    return `Esta é a missão ${data.mission?.id ?? ''}.${area ? ` O drone registrou ${num(area, 2)} metros quadrados de fachada` : ' O drone percorreu a fachada'} e o sistema encontrou ${ordered.length} ocorrência${ordered.length === 1 ? '' : 's'}${summary ? `: ${summary}` : ''}. Vou apresentar cada uma, da mais crítica para a menos crítica.`
  }
  if (step.kind === 'closing') {
    const top = ordered[0]
    if (!top) return 'Nenhuma ocorrência foi registrada nesta missão.'
    return `Fim do tour. A prioridade de vistoria é a ${top.id}, com risco de evolução ${top.risk?.level ?? 'indefinido'}. Todas as medidas são estimativas da câmera e a confirmação da causa e da gravidade exige vistoria de um engenheiro.`
  }
  const d = ordered.find((item) => item.id === step.detectionId)
  if (!d) return ''
  return describeDetection(d, ordered.indexOf(d), ordered.length)
}

const FOCUS_TAG = /\[\[FOCO:\s*([A-Z]{3}-\d{3})\s*\]\]/i

export function splitFocus(text: string) {
  const match = text.match(FOCUS_TAG)
  const clean = text.replace(/\[\[FOCO:[^\]]*\]?\]?/gi, '').replace(/\[\[?$/, '').trimEnd()
  return { text: clean, focusId: match ? match[1].toUpperCase() : null }
}

function normalize(text: string) {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

export function rulesAnswer(question: string, data: MissionData): { text: string; focusId: string | null } {
  const q = normalize(question)
  const ordered = tourOrder(data.detections)
  if (!ordered.length) return { text: 'Esta missão não tem ocorrências registradas.', focusId: null }
  const byId = ordered.find((d) => q.includes(d.id.toLowerCase()))
  if (byId) return { text: describeDetection(byId, 1, 3).replace(/^Seguimos para a próxima, a /, 'A '), focusId: byId.id }
  if (/(grave|critic|pior|perig|maior risco|urgente|prioridade)/.test(q)) {
    const d = ordered[0]
    return { text: `A mais grave é a ${d.id}: ${d.analysis?.category ?? 'ocorrência'} ${d.analysis?.orientation ?? ''} com ${widthText(d)} e risco de evolução ${d.risk?.level ?? 'indefinido'} (${d.risk?.score ?? '—'}/100).`, focusId: d.id }
  }
  if (/(estavel|menos grave|menor risco|leve|tranquil)/.test(q)) {
    const d = ordered[ordered.length - 1]
    return { text: `A mais estável é a ${d.id}: ${d.analysis?.category ?? 'ocorrência'} com ${widthText(d)} e risco de evolução ${d.risk?.level ?? 'indefinido'} (${d.risk?.score ?? '—'}/100).`, focusId: d.id }
  }
  if (/(maior|mais larga|mais aberta|abertura)/.test(q)) {
    const d = [...ordered].sort((a, b) => (b.analysis?.widthMm ?? 0) - (a.analysis?.widthMm ?? 0))[0]
    return { text: `A maior abertura é da ${d.id}, com ${widthText(d)}.`, focusId: d.id }
  }
  for (const orientation of ['diagonal', 'vertical', 'horizontal', 'mapeada']) {
    if (q.includes(orientation)) {
      const list = ordered.filter((d) => d.analysis?.orientation === orientation)
      if (!list.length) return { text: `Nenhuma ocorrência ${orientation} foi encontrada nesta missão.`, focusId: null }
      return { text: `${list.length === 1 ? 'Há uma ocorrência' : `Há ${list.length} ocorrências`} ${orientation}${list.length === 1 ? '' : 's'}: ${list.map((d) => `${d.id} (${d.analysis?.category}, risco ${d.risk?.level})`).join(', ')}.`, focusId: list[0].id }
    }
  }
  if (/(cresc|ativa|evolu|mudou|anterior)/.test(q)) {
    const grew = ordered.filter((d) => d.history?.grew)
    const compared = ordered.filter((d) => d.history)
    if (!compared.length) return { text: 'Ainda não há missão anterior no mesmo trecho para comparar o crescimento.', focusId: null }
    if (!grew.length) return { text: `As ${compared.length} ocorrências comparadas com a missão anterior não tiveram crescimento mensurável.`, focusId: null }
    return { text: `${grew.map((d) => d.id).join(', ')} cresce${grew.length === 1 ? 'u' : 'ram'} desde a missão anterior e ${grew.length === 1 ? 'é considerada ativa' : 'são consideradas ativas'}.`, focusId: grew[0].id }
  }
  const counts = ordered.map((d) => `${d.id} (${d.analysis?.category ?? 'pendente'}, risco ${d.risk?.level ?? '—'})`).join(', ')
  return { text: `Nesta missão há ${ordered.length} ocorrência${ordered.length === 1 ? '' : 's'}: ${counts}. Você pode perguntar qual é a mais grave, a mais estável, a de maior abertura ou sobre uma ocorrência específica pelo código.`, focusId: ordered[0].id }
}

export function compactDetections(detections: Detection[]) {
  return tourOrder(detections).map((d) => ({
    id: d.id,
    classe: d.analysis?.category ?? null,
    abertura_mm: d.analysis?.widthMm ?? null,
    incerteza_mm: d.analysis?.widthUncertaintyMm ?? null,
    orientacao: d.analysis?.orientation ?? null,
    comprimento_cm: Math.round((d.analysis ? Math.max(d.analysis.lengthM, d.sizeM.height, d.sizeM.width) : d.sizeM.diagonal) * 100),
    causa_provavel: d.analysis?.probableCause ?? null,
    risco: d.risk ? { nivel: d.risk.level, indice: d.risk.score } : null,
    cresceu_desde_missao_anterior: d.history ? d.history.grew : null,
    confianca_percentual: Math.round(d.confidence * 1000) / 10,
    observacoes: d.observations,
    status: d.status,
  }))
}
