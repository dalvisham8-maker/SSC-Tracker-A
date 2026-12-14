import type { Stage } from '../lib/stages'

export type Role = 'teacher' | 'student'

// Shape returned by public.get_my_context()
export interface MyContext {
  user_id: string
  role: Role | null
  full_name: string | null
  student_id: string | null
  self_study_mode: boolean
}

// Used on the teacher's "Students" screen (includes the invite code).
export interface StudentRow {
  id: string
  full_name: string
  user_id: string | null
  invite_code: string | null
  invite_expires_at: string | null
  self_study_mode: boolean
  approval_required: boolean
  created_at: string
}

export interface Subject {
  id: string
  name: string
  category: string
  sort_order: number
}

export interface Chapter {
  id: string
  subject_id: string
  chapter_no: string
  name: string
  sort_order: number
  priority: number // 1 low .. 3 high
  target_date: string | null
}

export type ApprovalStatus = 'none' | 'pending' | 'approved' | 'rejected'

export interface ChapterProgress {
  id: string
  student_id: string
  chapter_id: string
  stage: Stage
  stage_source: string
  stage_updated_at: string
  requested_stage: Stage | null
  approval_status: ApprovalStatus
  review_note: string | null
  student_note: string | null
}

export interface RoadmapPhase {
  id: string
  name: string
  start_date: string
  end_date: string
  focus: string
}

export type VerificationStatus = 'unverified' | 'verified' | 'corrected'

// One row of the database view v_tests_detail (a test plus its result, if any).
export interface TestRow {
  id: string
  student_id: string
  subject_id: string
  chapter_id: string | null
  test_number: number
  title: string | null
  test_type: string
  test_date: string
  total_marks: number
  retest_date: string | null
  source: 'teacher' | 'student'
  is_diagnostic: boolean
  result_id: string | null
  marks_obtained: number | null
  percentage: number | null
  band: 'critical' | 'weak' | 'satisfactory' | 'strong' | null
  verification_status: VerificationStatus | null
  main_weaknesses: string | null
  teacher_comments: string | null
  student_notes: string | null
}

export const MISTAKE_TYPES = [
  ['conceptual', 'Conceptual mistake'],
  ['formula_forgotten', 'Forgot the formula'],
  ['calculation', 'Calculation error'],
  ['silly', 'Silly mistake'],
  ['question_misunderstood', 'Misunderstood the question'],
  ['incomplete_answer', 'Incomplete answer'],
  ['poor_presentation', 'Poor presentation'],
  ['time_management', 'Time management'],
  ['spelling_grammar', 'Spelling / grammar'],
  ['map_diagram', 'Map / diagram error'],
] as const

export type MistakeSeverity = 'logged' | 'amber_warning' | 'red_repeated' | 'high_priority'
export type Resolution = 'open' | 'in_progress' | 'resolved'

export interface MistakeRow {
  id: string
  student_id: string
  subject_id: string
  chapter_id: string
  test_id: string | null
  test_number: number | null
  occurred_on: string
  mistake_type: string
  mistake_code: string
  description: string
  correct_method: string | null
  teacher_explanation: string | null
  correction_exercise: string | null
  resolution_status: Resolution
  student_note: string | null
  source: 'teacher' | 'student'
  teacher_reviewed_at: string | null
}

export interface Recurrence {
  subject_id: string
  chapter_id: string
  mistake_code: string
  occurrences: number
  severity: MistakeSeverity
  first_seen: string
  last_seen: string
  all_resolved: boolean
}

export interface Topic {
  id: string
  chapter_id: string
  name: string
  sort_order: number
}
