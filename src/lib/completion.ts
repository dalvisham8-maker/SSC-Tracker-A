import type { ChapterProgress, Topic } from '../types/app'
import { progressStatus, type Status } from './status'
import { stagePercent, type Stage } from './stages'

export interface Completion {
  total: number      // topics in the chapter
  done: number       // topics ticked
  remaining: number
  hasTopics: boolean
  percent: number    // topics ticked / total. With no topics yet, the 8-stage progress is used instead.
  status: Status
}

// Completed means every topic is ticked. Mastered is separate: it needs a teacher-verified test (see chapter stage).
export function chapterCompletion(topics: Topic[] | undefined, doneIds: Set<string>, progress: ChapterProgress | undefined): Completion {
  const list = topics ?? []
  const done = list.filter(t => doneIds.has(t.id)).length
  const stage: Stage = progress?.stage ?? 'not_started'
  const percent = list.length > 0 ? (done / list.length) * 100 : stagePercent(stage)
  return {
    total: list.length, done, remaining: list.length - done, hasTopics: list.length > 0,
    percent: Math.round(percent * 10) / 10, status: progressStatus(percent, 'Completed'),
  }
}
