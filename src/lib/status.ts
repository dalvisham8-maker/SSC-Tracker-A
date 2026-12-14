import type { TestRow } from '../types/app'

// ONE place that defines what every colour means. Colour is always paired with a text label and a symbol.
//   red     Not started / 0% / test failed
//   orange  Started, under 50%
//   yellow  50% to 99%
//   green   100% completed / test passed
//   blue    Test scheduled (upcoming)
//   purple  Test taken, awaiting evaluation
//   grey    Not applicable / no data
export type Tone = 'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'purple' | 'grey'

export const PASS_MARK = 40 // default pass mark (percent). The teacher can set a different one for each student.

export const TONE_BADGE: Record<Tone, string> = {
  red: 'bg-red-100 text-red-800 border-red-300',
  orange: 'bg-orange-100 text-orange-900 border-orange-300',
  yellow: 'bg-yellow-100 text-yellow-900 border-yellow-400',
  green: 'bg-green-100 text-green-800 border-green-300',
  blue: 'bg-blue-100 text-blue-800 border-blue-300',
  purple: 'bg-purple-100 text-purple-800 border-purple-300',
  grey: 'bg-slate-100 text-slate-700 border-slate-300',
}
export const TONE_BAR: Record<Tone, string> = {
  red: 'bg-red-600', orange: 'bg-orange-500', yellow: 'bg-yellow-500', green: 'bg-green-600',
  blue: 'bg-blue-600', purple: 'bg-purple-600', grey: 'bg-slate-400',
}
export const TONE_TEXT: Record<Tone, string> = {
  red: 'text-red-700', orange: 'text-orange-700', yellow: 'text-yellow-700', green: 'text-green-700',
  blue: 'text-blue-700', purple: 'text-purple-700', grey: 'text-slate-600',
}
export const TONE_HEX: Record<Tone, string> = {
  red: '#dc2626', orange: '#f97316', yellow: '#eab308', green: '#16a34a', blue: '#2563eb', purple: '#9333ea', grey: '#94a3b8',
}
export const TONE_ICON: Record<Tone, string> = { red: '●', orange: '◔', yellow: '◑', green: '✓', blue: '◷', purple: '⏳', grey: '–' }

export interface Status { tone: Tone; label: string; icon: string }

// Progress colour from a percentage. doneWord changes the label at 100% (e.g. "Completed", "Mastered").
export function progressStatus(percent: number | null | undefined, doneWord = 'Completed'): Status {
  if (percent === null || percent === undefined || Number.isNaN(percent)) return { tone: 'grey', label: 'No data', icon: TONE_ICON.grey }
  const p = Math.round(percent)
  if (p <= 0) return { tone: 'red', label: 'Not started', icon: TONE_ICON.red }
  if (p < 50) return { tone: 'orange', label: 'In progress', icon: TONE_ICON.orange }
  if (p < 100) return { tone: 'yellow', label: 'In progress', icon: TONE_ICON.yellow }
  return { tone: 'green', label: doneWord, icon: '✓' }
}

export type TestStatusKey = 'upcoming' | 'awaiting' | 'unverified' | 'passed' | 'failed'

// Status of one test, worked out only from stored facts.
export function testStatus(t: TestRow, today: string, passMark: number = PASS_MARK): Status & { key: TestStatusKey } {
  if (t.percentage === null) {
    if (t.test_date > today) return { key: 'upcoming', tone: 'blue', label: 'Scheduled', icon: TONE_ICON.blue }
    return { key: 'awaiting', tone: 'purple', label: 'Awaiting marks', icon: TONE_ICON.purple }
  }
  if (t.verification_status === 'unverified') {
    return { key: 'unverified', tone: 'purple', label: 'Submitted, awaiting teacher check', icon: TONE_ICON.purple }
  }
  return Number(t.percentage) >= passMark
    ? { key: 'passed', tone: 'green', label: 'Passed', icon: '✅' }
    : { key: 'failed', tone: 'red', label: 'Failed', icon: '❌' }
}

export const LEGEND: { tone: Tone; label: string; meaning: string }[] = [
  { tone: 'red', label: 'Red', meaning: 'Not started (0%), or a failed test' },
  { tone: 'orange', label: 'Orange', meaning: 'In progress, under 50%' },
  { tone: 'yellow', label: 'Yellow', meaning: 'In progress, 50% to 99%' },
  { tone: 'green', label: 'Green', meaning: '100% completed, or a passed test' },
  { tone: 'blue', label: 'Blue', meaning: 'Test scheduled (upcoming)' },
  { tone: 'purple', label: 'Purple', meaning: 'Test taken, waiting for the teacher to check' },
  { tone: 'grey', label: 'Grey', meaning: 'Nothing to show yet' },
]
