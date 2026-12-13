import type { TestRow, VerificationStatus, MistakeSeverity } from '../types/app'

export const BAND_TONE = { critical: 'crit', weak: 'warn', satisfactory: 'good', strong: 'good' } as const
export const BAND_TEXT = { critical: 'RED · Critical', weak: 'AMBER · Weak', satisfactory: 'GREEN · Satisfactory', strong: 'STRONG' } as const

export function verificationText(status: VerificationStatus | null, enteredByTeacher: boolean): string {
  if (status === 'unverified') return 'Student-entered / Unverified'
  if (status === 'corrected') return 'Corrected by teacher'
  return enteredByTeacher ? 'Teacher-entered / Verified' : 'Verified by teacher'
}

export const SEVERITY_TEXT: Record<MistakeSeverity, string> = {
  logged: 'Logged (1 time)',
  amber_warning: 'AMBER · repeated twice',
  red_repeated: 'RED · repeated 3 times',
  high_priority: 'HIGH PRIORITY · 4+ times',
}
export const SEVERITY_TONE = { logged: 'muted', amber_warning: 'warn', red_repeated: 'crit', high_priority: 'crit' } as const

// The test before this one for the same subject + chapter that has a result.
export function previousTest(test: TestRow, all: TestRow[]): TestRow | null {
  const same = all.filter(t =>
    t.id !== test.id && t.subject_id === test.subject_id && t.chapter_id === test.chapter_id &&
    t.percentage !== null &&
    (t.test_date < test.test_date || (t.test_date === test.test_date && t.test_number < test.test_number)))
  same.sort((a, b) => (a.test_date === b.test_date ? b.test_number - a.test_number : b.test_date.localeCompare(a.test_date)))
  return same[0] ?? null
}
