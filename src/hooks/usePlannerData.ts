import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { todayISO } from '../lib/date'

export interface TaskRow {
  id: string; student_id: string; task_date: string; subject_id: string | null; chapter_id: string | null
  title: string; daily_target: string | null; questions_target: number | null; revision_task: string | null
  homework: string | null; deadline: string | null; priority: 'low' | 'normal' | 'high'; source: 'teacher' | 'student'
}
export type TaskStatus = 'pending' | 'completed' | 'partially_completed' | 'not_completed'
export interface ProgressRow {
  id: string; task_id: string; status: TaskStatus; hours_spent: number | null; questions_solved: number | null
  revision_done: boolean; rescheduled_to: string | null; student_note: string | null; teacher_remark: string | null
}
export interface SessionRow {
  id: string; subject_id: string | null; chapter_id: string | null; session_date: string; duration_minutes: number
  session_kind: 'self_study' | 'teacher_session' | 'revision' | 'practice'; notes: string | null; source: 'teacher' | 'student'
}

const TASK_COLS = 'id, student_id, task_date, subject_id, chapter_id, title, daily_target, questions_target, revision_task, homework, deadline, priority, source'
const PROG_COLS = 'id, task_id, status, hours_spent, questions_solved, revision_done, rescheduled_to, student_note, teacher_remark'

// Tasks for one day (including tasks moved to that day), their progress, earlier unfinished tasks, and study sessions.
export function usePlannerData(studentId: string | null, date: string) {
  const [tasks, setTasks] = useState<TaskRow[]>([])
  const [progress, setProgress] = useState<Record<string, ProgressRow>>({})
  const [earlier, setEarlier] = useState<TaskRow[]>([])
  const [sessions, setSessions] = useState<SessionRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    if (!studentId) { setLoading(false); return }
    const moved = await supabase.from('daily_progress').select('task_id').eq('student_id', studentId).eq('rescheduled_to', date)
    const movedIds = (moved.data ?? []).map(r => r.task_id as string)
    const dayFilter = movedIds.length ? `task_date.eq.${date},id.in.(${movedIds.join(',')})` : `task_date.eq.${date}`
    const t = await supabase.from('daily_tasks').select(TASK_COLS).eq('student_id', studentId).or(dayFilter).order('created_at')
    const s = await supabase.from('study_sessions')
      .select('id, subject_id, chapter_id, session_date, duration_minutes, session_kind, notes, source')
      .eq('student_id', studentId).eq('session_date', date).order('created_at')
    // Earlier unfinished tasks are only shown when looking at today or later.
    let old: TaskRow[] = []
    let oldProg: ProgressRow[] = []
    if (date >= todayISO()) {
      const o = await supabase.from('daily_tasks').select(TASK_COLS).eq('student_id', studentId)
        .lt('task_date', todayISO()).order('task_date', { ascending: false }).limit(60)
      const rows = (o.data ?? []) as TaskRow[]
      if (rows.length) {
        const p = await supabase.from('daily_progress').select(PROG_COLS).in('task_id', rows.map(r => r.id))
        oldProg = (p.data ?? []) as ProgressRow[]
      }
      const done = new Set(oldProg.filter(p => p.status === 'completed' || p.rescheduled_to).map(p => p.task_id))
      old = rows.filter(r => !done.has(r.id))
    }
    const taskRows = (t.data ?? []) as TaskRow[]
    const ids = [...taskRows.map(r => r.id), ...old.map(r => r.id)]
    let prog: ProgressRow[] = []
    if (ids.length) {
      const p = await supabase.from('daily_progress').select(PROG_COLS).in('task_id', ids)
      if (p.error) { setError(friendlyError(p.error)); setLoading(false); return }
      prog = (p.data ?? []) as ProgressRow[]
    }
    const failed = moved.error ?? t.error ?? s.error
    if (failed) setError(friendlyError(failed))
    else {
      setTasks(taskRows); setEarlier(old); setSessions((s.data ?? []) as SessionRow[])
      setProgress(Object.fromEntries(prog.map(p => [p.task_id, p]))); setError(null)
    }
    setLoading(false)
  }, [studentId, date])

  useEffect(() => { setLoading(true); void reload() }, [reload])
  return { tasks, progress, earlier, sessions, loading, error, reload }
}
