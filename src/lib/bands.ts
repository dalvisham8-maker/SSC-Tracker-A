import type { TestRow, VerificationStatus, MistakeSeverity } from '../types/app'

// A level is plain information. The colour of a result comes from Passed / Failed (lib/status.ts).
export const BAND_TONE = { critical: 'grey', weak: 'grey', satisfactory: 'grey', strong: 'grey' } as const
export const BAND_TEXT = { critical: 'Level: RED · Critical', weak: 'Level: AMBER · Weak', satisfactory: 'Level: GREEN · Satisfactory', strong: 'Level: STRONG' } as const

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
export const SEVERITY_TONE = { logged: 'grey', amber_warning: 'orange', red_repeated: 'red', high_priority: 'red' } as const

// The test before this one for the same subject + chapter that has a result.
export function previousTest(test: TestRow, all: TestRow[]): TestRow | null {
  const same = all.filter(t =>
    t.id !== test.id && t.subject_id === test.subject_id && t.chapter_id === test.chapter_id &&
    t.percentage !== null &&
    (t.test_date < test.test_date || (t.test_date === test.test_date && t.test_number < test.test_number)))
  same.sort((a, b) => (a.test_date === b.test_date ? b.test_number - a.test_number : b.test_date.localeCompare(a.test_date)))
  return same[0] ?? null
}
