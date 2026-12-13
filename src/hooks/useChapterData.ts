import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import type { Chapter, ChapterProgress, Subject } from '../types/app'

export interface ChapterData {
  subjects: Subject[]
  chapters: Chapter[]
  progress: Record<string, ChapterProgress> // keyed by chapter id
  loading: boolean
  error: string | null
  reload: () => Promise<void>
}

// Natural order for chapter numbers such as "1", "2", "2.1", "10".
function byNumber(a: Chapter, b: Chapter): number {
  if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order
  return a.chapter_no.localeCompare(b.chapter_no, undefined, { numeric: true })
}

export function useChapterData(studentId: string | null): ChapterData {
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [chapters, setChapters] = useState<Chapter[]>([])
  const [progress, setProgress] = useState<Record<string, ChapterProgress>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    const subjectsQ = supabase.from('subjects').select('id, name, category, sort_order').eq('is_active', true).order('sort_order')
    const chaptersQ = supabase.from('chapters').select('id, subject_id, chapter_no, name, sort_order, priority, target_date').eq('is_active', true)
    const [s, c] = await Promise.all([subjectsQ, chaptersQ])
    let progressRows: ChapterProgress[] = []
    let progressError: string | null = null
    if (studentId) {
      const p = await supabase
        .from('chapter_progress')
        .select('id, student_id, chapter_id, stage, stage_source, stage_updated_at, requested_stage, approval_status, review_note, student_note')
        .eq('student_id', studentId)
      if (p.error) progressError = friendlyError(p.error)
      else progressRows = (p.data ?? []) as ChapterProgress[]
    }
    if (s.error || c.error || progressError) {
      setError(progressError ?? friendlyError(s.error ?? c.error))
    } else {
      setSubjects((s.data ?? []) as Subject[])
      setChapters(((c.data ?? []) as Chapter[]).sort(byNumber))
      setProgress(Object.fromEntries(progressRows.map(r => [r.chapter_id, r])))
      setError(null)
    }
    setLoading(false)
  }, [studentId])

  useEffect(() => { setLoading(true); void reload() }, [reload])

  return { subjects, chapters, progress, loading, error, reload }
}
