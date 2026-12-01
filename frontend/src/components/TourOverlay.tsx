import { ChevronLeft, ChevronRight, Pause, Play, X } from 'lucide-react'
import type { TourController } from '../hooks/useTour'
import type { Detection } from '../types'
import { num } from '../utils/report'

const POP_W = 300
const POP_H = 190

function EvidencePop({ detection }: { detection: Detection }) {
  const box = detection.bbox
  const imgH = Math.min(POP_H * 3, Math.max(POP_H * 1.15, (POP_H * 0.8) / Math.max(box.height / 100, 0.05)))
  const imgW = imgH * 4 / 3
  const cx = (box.x + box.width / 2) / 100 * imgW
  const cy = (box.y + box.height / 2) / 100 * imgH
  const left = Math.min(0, Math.max(POP_W - imgW, POP_W / 2 - cx))
  const top = Math.min(0, Math.max(POP_H - imgH, POP_H / 2 - cy))
  return <div className="tour-evidence" key={detection.id}>
    <div className="tour-evidence-img">
      <div className="tour-kenburns" style={{ width: imgW, height: imgH, left, top, transformOrigin: `${cx}px ${cy}px` }}>
        <img src={detection.frameUrl} alt={`Evidência da ${detection.id}`} />
        <div className="tour-box" style={{ left: `${box.x}%`, top: `${box.y}%`, width: `${box.width}%`, height: `${box.height}%` }}><span>{detection.id} · {num(detection.confidence * 100, 0)}%</span></div>
      </div>
    </div>
    <footer><span>Evidência <b>{detection.id}</b></span><span>{detection.observations} quadros</span></footer>
  </div>
}

export function TourOverlay({ tour, detection }: { tour: TourController; detection: Detection | null }) {
  if (!tour.active) return null
  const label = tour.step?.kind === 'intro' ? 'Visão geral' : tour.step?.kind === 'closing' ? 'Conclusão' : tour.step?.detectionId ?? ''
  return <>
    <div className="tour-chip">
      <i />
      <span>Tour guiado</span>
      <b>{label}</b>
      <div className="tour-dots">{Array.from({ length: tour.total }, (_, i) => <span key={i} className={i <= tour.index ? 'on' : ''} />)}</div>
      <div className="tour-controls">
        <button onClick={tour.prev} aria-label="Anterior"><ChevronLeft size={14} /></button>
        <button onClick={tour.togglePause} aria-label={tour.paused ? 'Continuar' : 'Pausar'}>{tour.paused ? <Play size={13} /> : <Pause size={13} />}</button>
        <button onClick={tour.next} aria-label="Próxima"><ChevronRight size={14} /></button>
        <button onClick={tour.stop} aria-label="Encerrar tour"><X size={14} /></button>
      </div>
    </div>
    {detection && tour.step?.kind === 'detection' && detection.id === tour.step.detectionId && <EvidencePop detection={detection} />}
    <div className="tour-subtitle">
      <header><div className={`tour-wave ${tour.typing ? 'on' : ''}`}><span /><span /><span /><span /><span /></div>{tour.typing ? 'Assistente narrando' : tour.paused ? 'Pausado' : 'Assistente'}</header>
      <p>{tour.text}{tour.typing && <i className="caret" />}</p>
    </div>
  </>
}
