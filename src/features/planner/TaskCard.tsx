import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useSubmit } from '../../hooks/useSubmit'
import { formatDate } from '../../lib/date'
import { Badge } from '../../components/ui/bits'
import { Button, Field, Notice } from '../../components/ui/ui'
import { Select, TextArea } from '../../components/ui/inputs'
import type { ProgressRow, TaskRow, TaskStatus } from '../../hooks/usePlannerData'

const STATUS_TEXT: Record<TaskStatus, string> = {
  pending: 'Not done yet', completed: 'Completed', partially_completed: 'Partly completed', not_completed: 'Not completed',
}
const TONE = { pending: 'muted', completed: 'good', partially_completed: 'warn', not_completed: 'crit' } as const

export default function TaskCard({ task, progress, context, viewDate, isTeacher, onChanged }: {
  task: TaskRow; progress: ProgressRow | undefined; context: string; viewDate: string
  isTeacher: boolean; onChanged: () => Promise<void>
}) {
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState<TaskStatus>(progress?.status ?? 'pending')
  const [hours, setHours] = useState(progress?.hours_spent == null ? '' : String(progress.hours_spent))
  const [solved, setSolved] = useState(progress?.questions_solved == null ? '' : String(progress.questions_solved))
  const [revDone, setRevDone] = useState(progress?.revision_done ?? false)
  const [resched, setResched] = useState(progress?.rescheduled_to ?? '')
  const [note, setNote] = useState(progress?.student_note ?? '')
  const [remark, setRemark] = useState(progress?.teacher_remark ?? '')
  const [localError, setLocalError] = useState<string | null>(null)

  const current = progress?.status ?? 'pending'
  const movedHere = progress?.rescheduled_to === viewDate && task.task_date !== viewDate
  const canDelete = isTeacher || task.source === 'student'

  const save = useSubmit(async () => {
    const body: Record<string, unknown> = { task_id: task.id, student_id: task.student_id }
    if (isTeacher) body.teacher_remark = remark.trim() || null
    else Object.assign(body, {
      status, hours_spent: hours.trim() ? Number(hours) : null, questions_solved: solved.trim() ? Number(solved) : null,
      revision_done: revDone, rescheduled_to: status === 'completed' ? null : (resched || null), student_note: note.trim() || null,
    })
    const { error } = await supabase.from('daily_progress').upsert(body, { onConflict: 'task_id' })
    if (error) throw error
    setOpen(false)
    await onChanged()
  })
  const remove = useSubmit(async () => {
    const { error } = await supabase.from('daily_tasks').delete().eq('id', task.id)
    if (error) throw error
    await onChanged()
  })

  function submit() {
    if (!isTeacher) {
      if (hours.trim() && !(Number(hours) >= 0 && Number(hours) <= 24)) return setLocalError('Hours must be between 0 and 24.')
      if (solved.trim() && !(Number.isInteger(Number(solved)) && Number(solved) >= 0)) return setLocalError('Questions solved must be a whole number.')
    }
    setLocalError(null)
    void save.run('Saved.')
  }

  return (
    <li className="space-y-2 rounded-xl border border-sky-200 bg-white p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-medium">{task.title}</div>
          {context && <div className="text-xs text-navy-500">{context}</div>}
        </div>
        <Badge tone={TONE[current]}>{STATUS_TEXT[current]}</Badge>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Badge tone={task.source === 'teacher' ? 'info' : 'muted'}>{task.source === 'teacher' ? 'Assigned by teacher' : 'Own task'}</Badge>
        {task.priority === 'high' && <Badge tone="crit">High priority</Badge>}
        {task.deadline && <Badge tone="info">Deadline {formatDate(task.deadline)}</Badge>}
        {movedHere && <Badge tone="warn">Moved here from {formatDate(task.task_date)}</Badge>}
        {task.task_date !== viewDate && !movedHere && <Badge tone="warn">From {formatDate(task.task_date)}</Badge>}
        {progress?.rescheduled_to && !movedHere && <Badge tone="info">Moved to {formatDate(progress.rescheduled_to)}</Badge>}
      </div>
      {task.daily_target && <p className="text-sm"><strong>Target:</strong> {task.daily_target}</p>}
      {task.questions_target !== null && <p className="text-sm"><strong>Questions:</strong> {progress?.questions_solved ?? 0} of {task.questions_target}</p>}
      {task.revision_task && <p className="text-sm"><strong>Revision:</strong> {task.revision_task}{progress?.revision_done ? ' (done)' : ''}</p>}
      {task.homework && <p className="text-sm"><strong>Homework:</strong> {task.homework}</p>}
      {progress?.hours_spent != null && <p className="text-sm"><strong>Time spent:</strong> {progress.hours_spent} h</p>}
      {progress?.student_note && <p className="text-sm text-navy-700"><strong>Her note:</strong> {progress.student_note}</p>}
      {progress?.teacher_remark && <p className="text-sm"><strong>Teacher remark:</strong> {progress.teacher_remark}</p>}

      {open && (
        <div className="space-y-2 rounded-lg bg-sky-50 p-3">
          {isTeacher ? (
            <TextArea label="Teacher remark" rows={2} value={remark} onChange={setRemark} />
          ) : (
            <>
              <Select label="Status" value={status} onChange={v => setStatus(v as TaskStatus)}>
                {(Object.keys(STATUS_TEXT) as TaskStatus[]).map(k => <option key={k} value={k}>{STATUS_TEXT[k]}</option>)}
              </Select>
              <div className="grid grid-cols-2 gap-3">
                <Field id={`h-${task.id}`} label="Hours spent" inputMode="decimal" value={hours} onChange={e => setHours(e.target.value)} />
                <Field id={`q-${task.id}`} label="Questions solved" inputMode="numeric" value={solved} onChange={e => setSolved(e.target.value)} />
              </div>
              {task.revision_task && (
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={revDone} onChange={e => setRevDone(e.target.checked)} /> Revision done</label>
              )}
              {status !== 'completed' && (
                <Field id={`r-${task.id}`} label="Move to another day (optional)" type="date" value={resched} onChange={e => setResched(e.target.value)} />
              )}
              <TextArea label="Your note" rows={2} value={note} onChange={setNote} />
            </>
          )}
          {(localError || save.error) && <Notice kind="error">{localError || save.error}</Notice>}
          <div className="flex gap-2">
            <Button loading={save.loading} onClick={submit}>Save</Button>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          </div>
        </div>
      )}
      {remove.error && <Notice kind="error">{remove.error}</Notice>}
      {!open && (
        <div className="flex flex-wrap gap-2 pt-1">
          <Button variant="ghost" onClick={() => setOpen(true)}>{isTeacher ? 'Add remark' : 'Update progress'}</Button>
          {canDelete && <Button variant="ghost" loading={remove.loading} onClick={() => {
            if (window.confirm(`Delete task "${task.title}"?`)) void remove.run(null)
          }}>Delete</Button>}
        </div>
      )}
    </li>
  )
}
