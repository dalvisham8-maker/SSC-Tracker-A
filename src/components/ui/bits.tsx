import type { ReactNode } from 'react'
import { STAGES, STAGE_LABEL, stageIndex, type Stage } from '../../lib/stages'

type Tone = 'navy' | 'good' | 'warn' | 'crit'

export function ProgressBar({ percent, tone = 'navy', label }: { percent: number; tone?: Tone; label?: string }) {
  const p = Math.max(0, Math.min(100, Math.round(percent)))
  const color = { navy: 'bg-navy-500', good: 'bg-good', warn: 'bg-warn', crit: 'bg-crit' }[tone]
  return (
    <div role="progressbar" aria-valuenow={p} aria-valuemin={0} aria-valuemax={100} aria-label={label}
      className="h-2.5 w-full overflow-hidden rounded-full bg-sky-100">
      <div className={`h-full ${color}`} style={{ width: `${p}%` }} />
    </div>
  )
}

export function Badge({ tone, children }: { tone: 'good' | 'warn' | 'crit' | 'info' | 'muted'; children: ReactNode }) {
  const cls = {
    good: 'bg-green-100 text-good',
    warn: 'bg-amber-100 text-warn',
    crit: 'bg-red-100 text-crit',
    info: 'bg-sky-100 text-navy-700',
    muted: 'bg-slate-100 text-slate-600',
  }[tone]
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${cls}`}>{children}</span>
}

export function StatTile({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: 'good' | 'warn' | 'crit' }) {
  const color = tone === 'good' ? 'text-good' : tone === 'warn' ? 'text-warn' : tone === 'crit' ? 'text-crit' : 'text-navy-900'
  return (
    <div className="rounded-xl border border-sky-200 bg-white p-3">
      <div className="text-xs text-navy-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold ${color}`}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-navy-500">{hint}</div>}
    </div>
  )
}

// Eight small segments: filled up to the current stage.
export function StageTracker({ stage }: { stage: Stage }) {
  const idx = stageIndex(stage)
  return (
    <div className="flex gap-1" role="img" aria-label={`Stage ${idx + 1} of ${STAGES.length}: ${STAGE_LABEL[stage]}`}>
      {STAGES.map((s, i) => (
        <span key={s} className={`h-2 flex-1 rounded-full ${i <= idx ? (stage === 'mastered' ? 'bg-good' : 'bg-navy-500') : 'bg-sky-100'}`} />
      ))}
    </div>
  )
}
