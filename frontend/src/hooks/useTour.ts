import { useCallback, useEffect, useRef, useState } from 'react'
import { edgeApi } from '../services/edgeApi'
import { buildTour, compactDetections, rulesNarration, type TourStep } from '../utils/tour'
import { useTypewriter } from './useTypewriter'
import type { MissionData } from '../types'

const HOLD_MS = 2600

export function useTour(data: MissionData, online: boolean, onFocus: (detectionId: string | null) => void) {
  const [steps, setSteps] = useState<TourStep[]>([])
  const [index, setIndex] = useState(-1)
  const [narration, setNarration] = useState({ key: '', text: '' })
  const [streaming, setStreaming] = useState(false)
  const [paused, setPaused] = useState(false)
  const dataRef = useRef(data)
  const focusRef = useRef(onFocus)
  const abort = useRef<AbortController | null>(null)
  dataRef.current = data
  focusRef.current = onFocus

  const active = index >= 0 && index < steps.length
  const step = active ? steps[index] : null
  const text = step && narration.key === step.key ? narration.text : ''
  const typed = useTypewriter(text, true, 42)

  const stop = useCallback(() => {
    abort.current?.abort()
    setIndex(-1)
    setNarration({ key: '', text: '' })
    setStreaming(false)
    setPaused(false)
  }, [])

  const start = useCallback(() => {
    const plan = buildTour(dataRef.current.detections)
    setSteps(plan)
    setPaused(false)
    setIndex(0)
  }, [])

  const next = useCallback(() => setIndex((i) => (i + 1 < steps.length ? i + 1 : -1)), [steps.length])
  const prev = useCallback(() => setIndex((i) => Math.max(0, i - 1)), [])

  useEffect(() => {
    if (!step) return
    focusRef.current(step.detectionId)
    const current = dataRef.current
    const base = rulesNarration(step, current)
    const controller = new AbortController()
    abort.current?.abort()
    abort.current = controller
    const setText = (value: string) => setNarration({ key: step.key, text: value })
    setText('')
    setStreaming(true)
    const detection = step.detectionId ? compactDetections(current.detections).find((d) => d.id === step.detectionId) : undefined
    const run = online
      ? edgeApi.narrate({ kind: step.kind, baseText: base, detection, mission: current.mission }, setText, controller.signal).catch(() => { if (!controller.signal.aborted) setText(base) })
      : Promise.resolve(setText(base))
    run.finally(() => { if (abort.current === controller) setStreaming(false) })
    return () => controller.abort()
  }, [step, online])

  useEffect(() => {
    if (!active || paused || streaming || typed.typing || !text) return
    const timer = window.setTimeout(() => setIndex((i) => (i + 1 < steps.length ? i + 1 : -1)), index === steps.length - 1 ? HOLD_MS * 2 : HOLD_MS)
    return () => window.clearTimeout(timer)
  }, [active, paused, streaming, typed.typing, text, index, steps.length])

  return {
    active,
    step,
    index,
    total: steps.length,
    text: typed.text,
    typing: typed.typing || streaming,
    paused,
    start,
    stop,
    next,
    prev,
    togglePause: () => setPaused((p) => !p),
  }
}

export type TourController = ReturnType<typeof useTour>
