import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import type { Chapter, ChapterProgress, Subject, Topic } from '../types/app'
import { chapterCompletion, type Completion } from '../lib/completion'

export interface ChapterData {
  subjects: Subject[]
  chapters: Chapter[]
  progress: Record<string, ChapterProgress> // keyed by chapter id
  topics: Record<string, Topic[]>           // keyed by chapter id
  doneTopics: Set<string>                   // topic ids this student has ticked
  completion: Record<string, Completion>    // keyed by chapter id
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
  const [topics, setTopics] = useState<Record<string, Topic[]>>({})
  const [doneTopics, setDoneTopics] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    const subjectsQ = supabase.from('subjects').select('id, name, category, sort_order').eq('is_active', true).order('sort_order')
    const chaptersQ = supabase.from('chapters').select('id, subject_id, chapter_no, name, sort_order, priority, target_date').eq('is_active', true)
    const topicsQ = supabase.from('chapter_topics').select('id, chapter_id, name, sort_order').order('sort_order').order('created_at')
    const [s, c, tq] = await Promise.all([subjectsQ, chaptersQ, topicsQ])
    let doneRows: string[] = []
    let doneError: string | null = null
    if (studentId) {
      const d = await supabase.from('topic_progress').select('topic_id').eq('student_id', studentId)
      if (d.error) doneError = friendlyError(d.error); else doneRows = (d.data ?? []).map(r => r.topic_id as string)
    }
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
    if (s.error || c.error || tq.error || progressError || doneError) {
      setError(progressError ?? doneError ?? friendlyError(s.error ?? c.error ?? tq.error))
    } else {
      setSubjects((s.data ?? []) as Subject[])
      setChapters(((c.data ?? []) as Chapter[]).sort(byNumber))
      setProgress(Object.fromEntries(progressRows.map(r => [r.chapter_id, r])))
      const byChapter: Record<string, Topic[]> = {}
      for (const t of (tq.data ?? []) as Topic[]) (byChapter[t.chapter_id] ??= []).push(t)
      setTopics(byChapter)
      setDoneTopics(new Set(doneRows))
      setError(null)
    }
    setLoading(false)
  }, [studentId])

  useEffect(() => { setLoading(true); void reload() }, [reload])

  const completion = useMemo(
    () => Object.fromEntries(chapters.map(c => [c.id, chapterCompletion(topics[c.id], doneTopics, progress[c.id])])),
    [chapters, topics, doneTopics, progress],
  )

  return { subjects, chapters, progress, topics, doneTopics, completion, loading, error, reload }
}
