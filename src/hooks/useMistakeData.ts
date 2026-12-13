import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import type { MistakeRow, Recurrence } from '../types/app'

export const recurrenceKey = (subject: string, chapter: string, code: string) => `${subject}|${chapter}|${code}`

export function useMistakeData(studentId: string | null) {
  const [mistakes, setMistakes] = useState<MistakeRow[]>([])
  const [recurrence, setRecurrence] = useState<Record<string, Recurrence>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    if (!studentId) { setMistakes([]); setRecurrence({}); setLoading(false); return }
    const m = await supabase.from('mistakes')
      .select('id, student_id, subject_id, chapter_id, test_id, test_number, occurred_on, mistake_type, mistake_code, description, correct_method, teacher_explanation, correction_exercise, resolution_status, student_note, source, teacher_reviewed_at')
      .eq('student_id', studentId)
      .order('occurred_on', { ascending: false })
      .order('created_at', { ascending: false })
    const r = await supabase.from('v_mistake_recurrence')
      .select('subject_id, chapter_id, mistake_code, occurrences, severity, first_seen, last_seen, all_resolved')
      .eq('student_id', studentId)
    if (m.error || r.error) setError(friendlyError(m.error ?? r.error))
    else {
      setMistakes((m.data ?? []) as MistakeRow[])
      const map: Record<string, Recurrence> = {}
      for (const row of (r.data ?? []) as Recurrence[]) map[recurrenceKey(row.subject_id, row.chapter_id, row.mistake_code)] = row
      setRecurrence(map)
      setError(null)
    }
    setLoading(false)
  }, [studentId])

  useEffect(() => { setLoading(true); void reload() }, [reload])
  return { mistakes, recurrence, loading, error, reload }
}
