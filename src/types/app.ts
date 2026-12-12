export type Role = 'teacher' | 'student'

// Shape returned by public.get_my_context()
export interface MyContext {
  user_id: string
  role: Role | null
  full_name: string | null
  student_id: string | null
  self_study_mode: boolean
}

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
