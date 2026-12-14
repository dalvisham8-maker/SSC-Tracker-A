import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { useAuth } from './AuthContext'

export interface StudentSummary {
  id: string
  full_name: string
  user_id: string | null
  self_study_mode: boolean
  approval_required: boolean
  exam_date: string | null
  pass_percentage: number
}

interface StudentState {
  students: StudentSummary[]
  student: StudentSummary | null // the student currently shown (the teacher picks; a student sees herself)
  studentId: string | null
  setStudentId: (id: string) => void
  reload: () => Promise<void>
  loading: boolean
  error: string | null
  isTeacher: boolean
}

const Ctx = createContext<StudentState | null>(null)
const KEY = 'ssc.selectedStudent'

function readSaved(): string | null {
  try { return localStorage.getItem(KEY) } catch { return null }
}
function saveSelected(id: string) {
  try { localStorage.setItem(KEY, id) } catch { /* convenience only */ }
}

export function StudentProvider({ children }: { children: ReactNode }) {
  const { ctx } = useAuth()
  const role = ctx?.role ?? null
  const myStudentId = ctx?.student_id ?? null

  const [students, setStudents] = useState<StudentSummary[]>([])
  const [selected, setSelected] = useState<string | null>(readSaved())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    if (!role) return
    if (role === 'student' && !myStudentId) { setStudents([]); setLoading(false); return }
    let q = supabase
      .from('students')
      .select('id, full_name, user_id, self_study_mode, approval_required, exam_date, pass_percentage')
      .is('archived_at', null)
      .order('full_name')
    if (role === 'student' && myStudentId) q = q.eq('id', myStudentId)
    const { data, error: err } = await q
    if (err) setError(friendlyError(err))
    else { setStudents((data ?? []) as StudentSummary[]); setError(null) }
    setLoading(false)
  }, [role, myStudentId])

  useEffect(() => { void reload() }, [reload])

  const studentId = role === 'student'
    ? myStudentId
    : (students.find(s => s.id === selected)?.id ?? students[0]?.id ?? null)
  const student = students.find(s => s.id === studentId) ?? null

  const value = useMemo<StudentState>(() => ({
    students, student, studentId, reload, loading, error,
    isTeacher: role === 'teacher',
    setStudentId: (id: string) => { setSelected(id); saveSelected(id) },
  }), [students, student, studentId, reload, loading, error, role])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStudent() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useStudent must be used inside StudentProvider')
  return v
}
