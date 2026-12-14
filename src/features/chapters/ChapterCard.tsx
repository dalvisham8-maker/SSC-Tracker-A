import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useSubmit } from '../../hooks/useSubmit'
import { formatDate, todayISO } from '../../lib/date'
import { STAGES, STAGE_LABEL, nextStage, stageIndex, type Stage } from '../../lib/stages'
import { Link } from 'react-router-dom'
import { Badge, StageTracker, StatusProgress } from '../../components/ui/bits'
import { TONE_TEXT, testStatus } from '../../lib/status'
import type { Completion } from '../../lib/completion'
import { Button, Notice } from '../../components/ui/ui'
import type { Chapter, ChapterProgress, TestRow, Topic } from '../../types/app'
import type { StudentSummary } from '../../context/StudentContext'
import ChapterForm from './ChapterForm'
import TopicList from './TopicList'

const PRIORITY = { 1: 'Low priority', 2: 'Medium priority', 3: 'High priority' } as const

export default function ChapterCard({ chapter, progress, student, isTeacher, revision, completion, topics, doneIds, tests, mistakeCount, passMark, onChanged }: {
  chapter: Chapter
  progress: ChapterProgress | undefined
  student: StudentSummary
  isTeacher: boolean
  revision?: string | null // why this chapter needs revision, if it does
  completion: Completion
  topics: Topic[]
  doneIds: Set<string>
  tests: TestRow[]      // this chapter's tests
  mistakeCount: number  // mistakes logged for this chapter
  passMark: number
  onChanged: () => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [note, setNote] = useState('')

  const stage: Stage = progress?.stage ?? 'not_started'
  const next = nextStage(stage)
  const pending = progress?.approval_status === 'pending'
  const needsApproval = !isTeacher && student.approval_required
  const ps = completion.status
  const overdue = Boolean(chapter.target_date && chapter.target_date < todayISO() && completion.percent < 100)

  // The student's or teacher's stage change (the database checks every rule again).
  const change = useSubmit(async (target: Stage) => {
    if (!progress) return
    const patch = needsApproval
      ? { approval_status: 'pending', requested_stage: target }
      : { stage: target }
    const { error } = await supabase.from('chapter_progress').update(patch).eq('id', progress.id)
    if (error) throw error
    await onChanged()
  })

  // Student cancels her own request; the teacher approves or rejects.
  const resolve = useSubmit(async (status: 'none' | 'approved' | 'rejected') => {
    if (!progress) return
    const patch = status === 'none'
      ? { approval_status: status }
      : { approval_status: status, review_note: note.trim() || null }
    const { error } = await supabase.from('chapter_progress').update(patch).eq('id', progress.id)
    if (error) throw error
    setNote('')
    await onChanged()
  })

  const remove = useSubmit(async () => {
    const { error } = await supabase.from('chapters').delete().eq('id', chapter.id)
    if (error) throw error
    await onChanged()
  })

  // Choices: any earlier stage, or exactly the next one (no skipping ahead).
  const options = STAGES.filter(s => stageIndex(s) < stageIndex(stage) || s === next)

  if (editing) {
    return (
      <ChapterForm subjectId={chapter.subject_id} nextSort={chapter.sort_order} initial={chapter}
        onDone={async () => { setEditing(false); await onChanged() }} onCancel={() => setEditing(false)} />
    )
  }

  return (
    <li className="space-y-2 rounded-xl border border-sky-200 bg-white p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase tracking-wide text-navy-500">Chapter {String(chapter.chapter_no).padStart(2, '0')}</div>
          <div className="font-medium">{chapter.name}</div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Badge tone={ps.tone} icon={ps.icon}>{ps.label}</Badge>
            {stage === 'mastered' && <Badge tone="green" icon="★">Mastered (teacher-verified)</Badge>}
            <span className="text-xs text-navy-500">{PRIORITY[chapter.priority as 1 | 2 | 3] ?? 'Medium priority'}</span>
            {chapter.target_date && (
              <Badge tone={overdue ? 'red' : 'grey'} icon={overdue ? '⚠' : ''}>
                {overdue ? 'Overdue: ' : 'Deadline: '}{formatDate(chapter.target_date)}
              </Badge>
            )}
            {pending && <Badge tone="purple">Waiting for approval</Badge>}
            {revision && <Badge tone="orange" icon="⟳">Needs revision</Badge>}
          </div>
        </div>
      </div>

      <StatusProgress percent={completion.percent} label={`Chapter ${chapter.chapter_no} progress`} doneWord="Completed" />
      <div className="text-sm">
        {completion.hasTopics
          ? <>Topics: <strong>{completion.done} of {completion.total}</strong> done · {completion.remaining} remaining</>
          : <span className="text-navy-500">No topics added yet — progress shows the stage below.</span>}
      </div>
      {revision && <p className="rounded-lg bg-orange-50 p-2 text-xs text-orange-900">Needs revision: {revision}</p>}

      <details className="rounded-lg border border-sky-100 p-2">
        <summary className="min-h-[44px] cursor-pointer text-sm font-medium leading-[44px]">Topics ({completion.done}/{completion.total})</summary>
        <TopicList chapterId={chapter.id} studentId={student.id} topics={topics} doneIds={doneIds} isTeacher={isTeacher} onChanged={onChanged} />
      </details>

      <div className="rounded-lg bg-slate-50 p-2 text-sm">
        <div className="mb-1 font-medium">Test for this chapter</div>
        {tests.length === 0 && <p className="text-navy-500">No test recorded for this chapter yet. <Link className="underline" to="/tests">Open Tests &amp; Results</Link></p>}
        <ul className="space-y-2">
          {tests.map(t => {
            const st = testStatus(t, todayISO(), passMark)
            return (
              <li key={t.id} className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={st.tone} icon={st.icon}>{st.label}</Badge>
                  <span>{t.title || `Test ${t.test_number}`} · {formatDate(t.test_date)}</span>
                </div>
                {t.percentage !== null && (
                  <div className={TONE_TEXT[st.tone]}>
                    {t.marks_obtained}/{t.total_marks} marks · {Math.round(Number(t.percentage))}% · {Number(t.percentage) >= passMark ? 'Pass' : 'Fail'} (pass mark {passMark}%)
                  </div>
                )}
                {t.teacher_comments && <div className="text-navy-700">Teacher: {t.teacher_comments}</div>}
                {t.main_weaknesses && <div className="text-navy-700">Needs improvement: {t.main_weaknesses}</div>}
              </li>
            )
          })}
        </ul>
        <div className="mt-1 text-xs text-navy-500">Mistakes logged: {mistakeCount}{mistakeCount > 0 && <> · <Link className="underline" to="/mistakes">view</Link></>}</div>
      </div>

      <details className="rounded-lg border border-sky-100 p-2">
        <summary className="min-h-[44px] cursor-pointer text-sm font-medium leading-[44px]">Learning stage: {STAGE_LABEL[stage]}</summary>
        <StageTracker stage={stage} />
        <p className="mt-1 text-xs text-navy-500">Stages are separate from topic completion. Mastered needs a teacher-verified test of at least 60%.</p>
      </details>

      {!progress && <p className="text-sm text-navy-500">Progress record is being set up. Refresh in a moment.</p>}

      {progress?.approval_status === 'rejected' && progress.review_note && (
        <Notice kind="info">Your teacher said: {progress.review_note}</Notice>
      )}

      {pending && progress?.requested_stage && (
        <div className="space-y-2 rounded-lg border border-purple-300 bg-purple-50 p-3 text-sm">
          <div>Requested stage: <strong>{STAGE_LABEL[progress.requested_stage]}</strong></div>
          {isTeacher ? (
            <>
              <input aria-label="Note for the student (optional)" placeholder="Note for the student (optional)"
                value={note} onChange={e => setNote(e.target.value)} maxLength={500}
                className="w-full min-h-[44px] rounded-lg border border-sky-200 bg-white px-3" />
              <div className="flex gap-2">
                <Button loading={resolve.loading} onClick={() => void resolve.run('Approved.', 'approved')}>Approve</Button>
                <Button variant="ghost" loading={resolve.loading} onClick={() => void resolve.run('Rejected.', 'rejected')}>Reject</Button>
              </div>
            </>
          ) : (
            <Button variant="ghost" loading={resolve.loading} onClick={() => void resolve.run('Request cancelled.', 'none')}>Cancel request</Button>
          )}
        </div>
      )}

      {progress && !pending && (
        <label className="block text-sm">
          <span className="mb-1 block text-navy-500">{needsApproval ? 'Ask your teacher to change the stage' : 'Change stage'}</span>
          <select value="" disabled={change.loading}
            onChange={e => { if (e.target.value) void change.run(needsApproval ? 'Request sent to your teacher.' : 'Stage updated.', e.target.value as Stage) }}
            className="w-full min-h-[44px] rounded-lg border border-sky-200 bg-white px-3">
            <option value="">{next ? `Next: ${STAGE_LABEL[next]}…` : 'Choose…'}</option>
            {options.map(s => (
              <option key={s} value={s}>{stageIndex(s) < stageIndex(stage) ? `Go back to: ${STAGE_LABEL[s]}` : `Mark as: ${STAGE_LABEL[s]}`}</option>
            ))}
          </select>
        </label>
      )}

      {(change.error || resolve.error || remove.error) && <Notice kind="error">{change.error || resolve.error || remove.error}</Notice>}
      {(change.success || resolve.success) && <Notice kind="success">{change.success || resolve.success}</Notice>}

      {isTeacher && (
        <div className="flex gap-2 pt-1">
          <Button variant="ghost" onClick={() => setEditing(true)}>Edit</Button>
          <Button variant="ghost" loading={remove.loading} onClick={() => {
            if (window.confirm(`Delete chapter "${chapter.name}"? Progress recorded for it will also be removed.`)) void remove.run(null)
          }}>Delete</Button>
        </div>
      )}
    </li>
  )
}
