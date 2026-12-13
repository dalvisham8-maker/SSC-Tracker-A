import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import type { TestRow } from '../types/app'

export function useTestData(studentId: string | null) {
  const [tests, setTests] = useState<TestRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    if (!studentId) { setTests([]); setLoading(false); return }
    const { data, error: err } = await supabase
      .from('v_tests_detail')
      .select('id, student_id, subject_id, chapter_id, test_number, title, test_type, test_date, total_marks, retest_date, source, is_diagnostic, result_id, marks_obtained, percentage, band, verification_status, main_weaknesses, teacher_comments, student_notes')
      .eq('student_id', studentId)
      .order('test_date', { ascending: false })
      .order('test_number', { ascending: false })
    if (err) setError(friendlyError(err))
    else { setTests((data ?? []) as TestRow[]); setError(null) }
    setLoading(false)
  }, [studentId])

  useEffect(() => { setLoading(true); void reload() }, [reload])
  return { tests, loading, error, reload }
}
