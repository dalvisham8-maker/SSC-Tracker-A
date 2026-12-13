import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useSubmit } from '../../hooks/useSubmit'
import { formatDate, todayISO } from '../../lib/date'
import { STAGES, STAGE_LABEL, nextStage, stageIndex, stagePercent, type Stage } from '../../lib/stages'
import { Badge, StageTracker } from '../../components/ui/bits'
import { Button, Notice } from '../../components/ui/ui'
import type { Chapter, ChapterProgress } from '../../types/app'
import type { StudentSummary } from '../../context/StudentContext'
import ChapterForm from './ChapterForm'

const PRIORITY = { 1: 'Low priority', 2: 'Medium priority', 3: 'High priority' } as const

export default function ChapterCard({ chapter, progress, student, isTeacher, onChanged }: {
  chapter: Chapter
  progress: ChapterProgress | undefined
  student: StudentSummary
  isTeacher: boolean
  onChanged: () => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [note, setNote] = useState('')

  const stage: Stage = progress?.stage ?? 'not_started'
  const next = nextStage(stage)
  const pending = progress?.approval_status === 'pending'
  const needsApproval = !isTeacher && student.approval_required
  const overdue = Boolean(chapter.target_date && chapter.target_date < todayISO() && stage !== 'mastered')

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
          <div className="font-medium">{chapter.chapter_no}. {chapter.name}</div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Badge tone={chapter.priority === 3 ? 'crit' : chapter.priority === 2 ? 'warn' : 'muted'}>
              {PRIORITY[chapter.priority as 1 | 2 | 3] ?? 'Medium priority'}
            </Badge>
            {chapter.target_date && (
              <Badge tone={overdue ? 'crit' : 'info'}>
                {overdue ? 'Overdue: ' : 'Deadline: '}{formatDate(chapter.target_date)}
              </Badge>
            )}
            {pending && <Badge tone="warn">Waiting for approval</Badge>}
          </div>
        </div>
        <div className="text-right text-xs text-navy-500">{stagePercent(stage)}%</div>
      </div>

      <StageTracker stage={stage} />
      <div className="text-sm font-medium">{STAGE_LABEL[stage]}</div>

      {!progress && <p className="text-sm text-navy-500">Progress record is being set up. Refresh in a moment.</p>}

      {progress?.approval_status === 'rejected' && progress.review_note && (
        <Notice kind="info">Your teacher said: {progress.review_note}</Notice>
      )}

      {pending && progress?.requested_stage && (
        <div className="space-y-2 rounded-lg bg-amber-50 p-3 text-sm">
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
