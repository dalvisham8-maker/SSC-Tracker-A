// The 8 chapter stages, in order. The database enforces the same order and the mastery rules.
export const STAGES = [
  'not_started',
  'theory_completed',
  'practice_completed',
  'first_test_completed',
  'corrections_completed',
  'revision_completed',
  'final_test_passed',
  'mastered',
] as const

export type Stage = (typeof STAGES)[number]

export const STAGE_LABEL: Record<Stage, string> = {
  not_started: 'Not started',
  theory_completed: 'Theory completed',
  practice_completed: 'Question practice completed',
  first_test_completed: 'First test completed',
  corrections_completed: 'Corrections completed',
  revision_completed: 'Revision completed',
  final_test_passed: 'Final test passed',
  mastered: 'Mastered',
}

export function stageIndex(s: Stage): number {
  return STAGES.indexOf(s)
}

export function nextStage(s: Stage): Stage | null {
  const i = stageIndex(s)
  return i < STAGES.length - 1 ? STAGES[i + 1] : null
}

// 0% for "Not started" up to 100% for "Mastered". Used for the progress bars only.
export function stagePercent(s: Stage): number {
  return Math.round((stageIndex(s) / (STAGES.length - 1)) * 100)
}
