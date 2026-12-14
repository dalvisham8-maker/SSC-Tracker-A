import type { Recurrence, TestRow } from '../types/app'
import { PASS_MARK } from './status'

// Chapters that need another look, with the reason. Uses only stored tests and mistakes.
export function revisionReasons(tests: TestRow[], recurrence: Record<string, Recurrence>, passMark: number = PASS_MARK): Record<string, string> {
  const out: Record<string, string> = {}
  const latest = new Map<string, TestRow>()
  for (const t of tests) {
    if (!t.chapter_id || t.percentage === null || t.verification_status === 'unverified') continue
    const cur = latest.get(t.chapter_id)
    if (!cur || t.test_date > cur.test_date || (t.test_date === cur.test_date && t.test_number > cur.test_number)) latest.set(t.chapter_id, t)
  }
  for (const [chapter, t] of latest) {
    if (Number(t.percentage) < passMark) out[chapter] = `the latest checked test was ${Math.round(Number(t.percentage))}%, below the pass mark of ${passMark}%.`
  }
  for (const r of Object.values(recurrence)) {
    if ((r.severity === 'red_repeated' || r.severity === 'high_priority') && !r.all_resolved && !out[r.chapter_id]) {
      out[r.chapter_id] = `the mistake "${r.mistake_code}" has happened ${r.occurrences} times and is not resolved.`
    }
  }
  return out
}
