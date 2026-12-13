import type { Chapter, ChapterProgress, Subject } from '../types/app'
import { STAGES, stagePercent, type Stage } from './stages'
import { todayISO } from './date'

export interface SubjectStats {
  subject: Subject
  total: number
  mastered: number
  percent: number // average stage progress, 0-100
}

export interface ChapterStats {
  total: number
  mastered: number
  pending: number // chapters not yet mastered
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
): ChapterStats {
  const today = todayISO()
  const byStage = Object.fromEntries(STAGES.map(s => [s, 0])) as Record<Stage, number>
  let percentSum = 0
  let overdue = 0
  let awaiting = 0

  for (const c of chapters) {
    const p = progress[c.id]
    const stage: Stage = p?.stage ?? 'not_started'
    byStage[stage] += 1
    percentSum += stagePercent(stage)
    if (c.target_date && c.target_date < today && stage !== 'mastered') overdue += 1
    if (p?.approval_status === 'pending') awaiting += 1
  }

  const total = chapters.length
  const mastered = byStage.mastered
  const notStarted = byStage.not_started

  const bySubject: SubjectStats[] = subjects.map(subject => {
    const list = chapters.filter(c => c.subject_id === subject.id)
    const sum = list.reduce((acc, c) => acc + stagePercent(progress[c.id]?.stage ?? 'not_started'), 0)
    return {
      subject,
      total: list.length,
      mastered: list.filter(c => progress[c.id]?.stage === 'mastered').length,
      percent: list.length ? Math.round(sum / list.length) : 0,
    }
  })

  return {
    total,
    mastered,
    pending: total - mastered,
    notStarted,
    inProgress: total - mastered - notStarted,
    completionPercent: total ? Math.round(percentSum / total) : 0,
    overdue,
    awaitingApproval: awaiting,
    byStage,
    bySubject,
  }
}
