import { useState, type ReactNode } from 'react'
import { STAGES, STAGE_LABEL, stageIndex, stagePercent, type Stage } from '../../lib/stages'
import { LEGEND, TONE_BADGE, TONE_BAR, TONE_ICON, TONE_TEXT, progressStatus, type Tone } from '../../lib/status'

// Older code uses these names; they map onto the colour system.
type OldTone = 'good' | 'warn' | 'crit' | 'info' | 'muted' | 'navy'
const OLD: Record<OldTone, Tone> = { good: 'green', warn: 'orange', crit: 'red', info: 'blue', muted: 'grey', navy: 'blue' }
const toTone = (t: Tone | OldTone): Tone => (t in OLD ? OLD[t as OldTone] : (t as Tone))

// Bar colour follows the percentage unless a tone is given.
export function ProgressBar({ percent, tone, label }: { percent: number; tone?: Tone | OldTone; label?: string }) {
  const p = Math.max(0, Math.min(100, Math.round(percent)))
  const color = TONE_BAR[tone ? toTone(tone) : progressStatus(p).tone]
  return (
    <div role="progressbar" aria-valuenow={p} aria-valuemin={0} aria-valuemax={100} aria-label={label}
      className="h-3 w-full overflow-hidden rounded-full bg-slate-200">
      <div className={`h-full ${color} transition-all`} style={{ width: `${p}%` }} />
    </div>
  )
}

// Bar + the number + a word, so colour is never the only signal.
export function StatusProgress({ percent, label, doneWord, detail }: { percent: number; label?: string; doneWord?: string; detail?: string }) {
  const s = progressStatus(percent, doneWord)
  return (
    <div className="space-y-1">
      <ProgressBar percent={percent} label={label} />
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className={`font-medium ${TONE_TEXT[s.tone]}`}>{s.icon} {s.label}</span>
        <span className="text-navy-500">{detail ? `${detail} · ` : ''}{Math.round(percent)}%</span>
      </div>
    </div>
  )
}

export function Badge({ tone, children, icon }: { tone: Tone | OldTone; children: ReactNode; icon?: string }) {
  const t = toTone(tone)
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${TONE_BADGE[t]}`}>
      {icon !== undefined ? icon : TONE_ICON[t]}{icon === '' ? '' : ' '}{children}
    </span>
  )
}

export function StatTile({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: Tone | OldTone }) {
  const t = tone ? toTone(tone) : null
  return (
    <div className={`rounded-xl border p-3 ${t ? TONE_BADGE[t] : 'border-sky-200 bg-white text-navy-900'}`}>
      <div className="text-xs opacity-80">{label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
      {hint && <div className="mt-0.5 text-xs opacity-80">{hint}</div>}
    </div>
  )
}

// Eight small segments: filled up to the current stage, coloured by how far along the chapter is.
export function StageTracker({ stage }: { stage: Stage }) {
  const idx = stageIndex(stage)
  const bar = TONE_BAR[progressStatus(stagePercent(stage)).tone]
  return (
    <div className="flex gap-1" role="img" aria-label={`Stage ${idx + 1} of ${STAGES.length}: ${STAGE_LABEL[stage]}`}>
      {STAGES.map((s, i) => <span key={s} className={`h-2.5 flex-1 rounded-full ${i <= idx && stage !== 'not_started' ? bar : 'bg-slate-200'}`} />)}
    </div>
  )
}

export function StatusLegend() {
  const [open, setOpen] = useState(false)
  return (
    <div className="rounded-lg bg-sky-100 p-3 text-xs text-navy-700">
      <button className="font-medium underline" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide colour guide' : 'What do the colours mean?'}</button>
      {open && (
        <ul className="mt-2 space-y-1.5">
          {LEGEND.map(l => <li key={l.tone} className="flex items-center gap-2"><Badge tone={l.tone}>{l.label}</Badge><span>{l.meaning}</span></li>)}
          <li className="pt-1 text-navy-500">Every colour also has a word next to it.</li>
        </ul>
      )}
    </div>
  )
}
