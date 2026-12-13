import { useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { daysUntil, formatDate, todayISO } from '../../lib/date'
import { useSubmit } from '../../hooks/useSubmit'
import { Button, Card, Field, Notice } from '../../components/ui/ui'
import type { StudentSummary } from '../../context/StudentContext'

// "How close are we?" The student (or her teacher) sets the date of the first exam.
export default function ExamCountdown({ student, isTeacher, reload }:
  { student: StudentSummary; isTeacher: boolean; reload: () => Promise<void> }) {
  const [editing, setEditing] = useState(false)
  const [date, setDate] = useState(student.exam_date ?? '')
  const [localError, setLocalError] = useState<string | null>(null)

  const save = useSubmit(async (value: string | null) => {
    const { error } = await supabase.rpc('set_exam_date', { p_student: student.id, p_date: value })
    if (error) throw error
    await reload()
    setEditing(false)
  })

  const days = student.exam_date ? daysUntil(student.exam_date) : null
  const owner = isTeacher ? `${student.full_name}'s` : 'Your'
  const tone = days === null ? 'text-navy-900' : days <= 7 ? 'text-crit' : days <= 21 ? 'text-warn' : 'text-navy-900'

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!date) return setLocalError('Choose the date of the first exam.')
    if (date < todayISO()) return setLocalError('The exam date cannot be in the past.')
    setLocalError(null)
    void save.run('Exam date saved.', date)
  }

  const showForm = editing || days === null

  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-semibold">{owner} first exam</h2>
      {days !== null && !editing && (
        <div>
          <div className={`text-4xl font-bold ${tone}`}>
            {days > 1 && `${days} days to go`}
            {days === 1 && '1 day to go'}
            {days === 0 && 'Exam day is today'}
            {days < 0 && 'The exam date has passed'}
          </div>
          <div className="mt-1 text-sm text-navy-500">
            {formatDate(student.exam_date as string)}
            {days === 1 && ' (tomorrow)'}
          </div>
          {days < 0 && <p className="mt-2 text-sm">If the exam date has changed, set the new date.</p>}
        </div>
      )}
      {showForm && (
        <form onSubmit={onSubmit} className="space-y-3" noValidate>
          {days === null && <p className="text-sm">Set the date of the first exam to start the countdown.</p>}
          <Field id="exam-date" label="Date of first exam" type="date" min={todayISO()} value={date} onChange={e => setDate(e.target.value)} />
          {(localError || save.error) && <Notice kind="error">{localError || save.error}</Notice>}
          <div className="flex gap-2">
            <Button type="submit" loading={save.loading}>Save date</Button>
            {days !== null && <Button type="button" variant="ghost" onClick={() => { setEditing(false); setDate(student.exam_date ?? '') }}>Cancel</Button>}
          </div>
        </form>
      )}
      {!showForm && (
        <Button variant="ghost" onClick={() => { setDate(student.exam_date ?? ''); setEditing(true) }}>Change date</Button>
      )}
      {save.success && !showForm && <Notice kind="success">{save.success}</Notice>}
    </Card>
  )
}
