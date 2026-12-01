import type { AssistantInfo, Detection, DetectionStatus, EdgeStatus, MissionData, MissionInfo, MissionSummary, StartSettings } from '../types'

async function streamText(url: string, body: unknown, onChunk: (text: string) => void, signal: AbortSignal) {
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })
  if (!response.ok || !response.body) throw new Error(`Erro ${response.status}`)
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    text += decoder.decode(value, { stream: true })
    onChunk(text)
  }
  return text
}

async function request<T>(url: string, init?: RequestInit & { timeout?: number }): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    signal: AbortSignal.timeout(init?.timeout ?? 4000),
  })
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { detail?: unknown } | null
    const detail = typeof body?.detail === 'string' ? body.detail : `Erro ${response.status}`
    throw new Error(detail)
  }
  return response.json() as Promise<T>
}

type RawMission = Omit<MissionData, 'duration' | 'mosaicUrl'> & { duration?: number; elapsed?: number; mosaicUrl?: string | null }

export function normalizeMission(raw: RawMission, mosaicUrl: string | null): MissionData {
  return {
    mission: raw.mission,
    duration: raw.duration ?? raw.elapsed ?? 0,
    detections: raw.detections ?? [],
    path: raw.path ?? [],
    telemetry: raw.telemetry ?? {},
    mosaic: raw.mosaic ?? { revision: 0, width: 10, height: 6 },
    mosaicUrl,
  }
}

export const edgeApi = {
  status: () => request<EdgeStatus>('/api/status', { timeout: 1500 }),
  start: (settings: StartSettings) => request<EdgeStatus>('/api/stream/start', { method: 'POST', body: JSON.stringify(settings), timeout: 8000 }),
  stop: () => request<EdgeStatus>('/api/stream/stop', { method: 'POST', timeout: 10000 }),
  missions: () => request<MissionSummary[]>('/api/missions'),
  mission: async (id: string) => {
    const raw = await request<RawMission>(`/api/missions/${encodeURIComponent(id)}`)
    return normalizeMission(raw, raw.mosaicUrl ?? null)
  },
  setStatus: (id: string, status: DetectionStatus) => request<Detection>(`/api/detections/${encodeURIComponent(id)}/status`, { method: 'POST', body: JSON.stringify({ status }) }),
  assistant: () => request<AssistantInfo>('/api/assistant', { timeout: 2500 }),
  streamReport: async (body: { missionId?: string | null; detectionId?: string; detection?: Detection; mission?: MissionInfo | null }, onChunk: (text: string) => void, signal: AbortSignal) => {
    const response = await fetch('/api/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })
    if (!response.ok || !response.body) throw new Error(`Erro ${response.status}`)
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let text = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      text += decoder.decode(value, { stream: true })
      onChunk(text)
    }
    return text
  },
  narrate: (body: { kind: string; baseText: string; detection?: unknown; mission?: MissionInfo | null }, onChunk: (text: string) => void, signal: AbortSignal) => streamText('/api/narrate', body, onChunk, signal),
  ask: (body: { question: string; detections: unknown[]; mission?: MissionInfo | null; fallback?: { text: string; focusId: string | null } }, onChunk: (text: string) => void, signal: AbortSignal) => streamText('/api/ask', body, onChunk, signal),
  socketUrl: () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/inspection`,
  liveFeedUrl: (missionId: string | null) => `/api/live.mjpg?m=${missionId ?? ''}`,
}
