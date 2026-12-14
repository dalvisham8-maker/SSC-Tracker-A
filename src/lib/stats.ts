import type { Chapter, ChapterProgress, Subject } from '../types/app'
import type { Completion } from './completion'
import { STAGES, stagePercent, type Stage } from './stages'
import { todayISO } from './date'

export interface SubjectStats {
  subject: Subject
  total: number
  mastered: number
  completed: number // every topic ticked (or fully through the stages when a chapter has no topics)
  percent: number // average chapter completion, 0-100
}

export interface ChapterStats {
  total: number
  mastered: number
  completed: number
  pending: number // chapters not yet completed
  notStarted: number
  inProgress: number
  completionPercent: number // average stage progress across all chapters
  overdue: number
  awaitingApproval: number
  byStage: Record<Stage, number>
  bySubject: SubjectStats[]
}

// Everything here is calculated from stored records only. Nothing is estimated.
export function chapterStats(
  subjects: Subject[],
  chapters: Chapter[],
  progress: Record<string, ChapterProgress>,
  completion?: Record<string, Completion>,
): ChapterStats {
  // Percent of a chapter: topics ticked when the chapter has topics, otherwise its 8-stage progress.
  const pct = (c: Chapter): number => completion?.[c.id]?.percent ?? stagePercent(progress[c.id]?.stage ?? 'not_started')
  const today = todayISO()
  const byStage = Object.fromEntries(STAGES.map(s => [s, 0])) as Record<Stage, number>
  let percentSum = 0
  let overdue = 0
  let awaiting = 0
  let completed = 0
  let started = 0
  let idle = 0

  for (const c of chapters) {
    const p = progress[c.id]
    const stage: Stage = p?.stage ?? 'not_started'
    byStage[stage] += 1
    percentSum += pct(c)
    const cp = pct(c)
    if (cp >= 100) completed += 1
    else if (cp <= 0) idle += 1
    else started += 1
    if (c.target_date && c.target_date < today && cp < 100) overdue += 1
    if (p?.approval_status === 'pending') awaiting += 1
  }

  const total = chapters.length
  const mastered = byStage.mastered

  const bySubject: SubjectStats[] = subjects.map(subject => {
    const list = chapters.filter(c => c.subject_id === subject.id)
    const sum = list.reduce((acc, c) => acc + pct(c), 0)
    return {
      subject,
      total: list.length,
      mastered: list.filter(c => progress[c.id]?.stage === 'mastered').length,
      completed: list.filter(c => pct(c) >= 100).length,
      percent: list.length ? Math.round(sum / list.length) : 0,
    }
  })

  return {
    total,
    mastered,
    completed,
    pending: total - completed,
    notStarted: idle,
    inProgress: started,
    completionPercent: total ? Math.round(percentSum / total) : 0,
    overdue,
    awaitingApproval: awaiting,
    byStage,
    bySubject,
  }
}
