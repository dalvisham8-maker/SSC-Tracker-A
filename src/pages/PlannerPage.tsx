import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useStudent } from '../context/StudentContext'
import { useChapterData } from '../hooks/useChapterData'
import { usePlannerData, type TaskRow } from '../hooks/usePlannerData'
import { useSubmit } from '../hooks/useSubmit'
import { addDays, formatDate, todayISO } from '../lib/date'
import { Badge, StatTile } from '../components/ui/bits'
import { Button, Card, Notice } from '../components/ui/ui'
import TaskForm from '../features/planner/TaskForm'
import TaskCard from '../features/planner/TaskCard'
import SessionForm from '../features/planner/SessionForm'

const KIND: Record<string, string> = { self_study: 'Self-study', teacher_session: 'Teacher session', revision: 'Revision', practice: 'Practice' }

export default function PlannerPage() {
  const { student, studentId, isTeacher, loading: sLoading } = useStudent()
  const [params, setParams] = useSearchParams()
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') ?? '') ? params.get('date')! : todayISO()
  const cd = useChapterData(studentId)
  const pd = usePlannerData(studentId, date)
  const [addingTask, setAddingTask] = useState(false)
  const [addingSession, setAddingSession] = useState(false)

  const delSession = useSubmit(async (id: string) => {
    const { error } = await supabase.from('study_sessions').delete().eq('id', id)
    if (error) throw error
    await pd.reload()
  })

  if (sLoading || cd.loading || pd.loading) return <p className="p-4">Loading…</p>
  if (!student) return <Card><p>{isTeacher ? 'Add a student first.' : 'Your account is not linked to a student record yet.'}</p>
    {isTeacher && <Link className="mt-2 inline-block underline" to="/students">Go to Students</Link>}</Card>
  if (cd.error || pd.error) return <Notice kind="error">{cd.error || pd.error}</Notice>

  const go = (d: string) => setParams(d === todayISO() ? {} : { date: d })
  const subjectName = (id: string | null) => cd.subjects.find(s => s.id === id)?.name
  const chapterName = (id: string | null) => { const c = cd.chapters.find(x => x.id === id); return c ? `${c.chapter_no}. ${c.name}` : undefined }
  const ctx = (t: TaskRow) => [subjectName(t.subject_id), chapterName(t.chapter_id)].filter(Boolean).join(' · ')

  const done = pd.tasks.filter(t => pd.progress[t.id]?.status === 'completed').length
  const hours = pd.tasks.reduce((n, t) => n + (pd.progress[t.id]?.hours_spent ?? 0), 0)
  const minutes = pd.sessions.reduce((n, s) => n + s.duration_minutes, 0)
  const sessionLabel = (s: typeof pd.sessions[number]) => [KIND[s.session_kind], subjectName(s.subject_id), chapterName(s.chapter_id)].filter(Boolean).join(' · ')

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Daily planner</h1>
        <p className="text-sm text-navy-500">{student.full_name}</p>
      </div>

      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" onClick={() => go(addDays(date, -1))} aria-label="Previous day">‹</Button>
        <div className="text-center">
          <div className="font-medium">{formatDate(date)}</div>
          {date === todayISO() ? <Badge tone="info">Today</Badge> : <button className="text-xs underline" onClick={() => go(todayISO())}>Go to today</button>}
        </div>
        <Button variant="ghost" onClick={() => go(addDays(date, 1))} aria-label="Next day">›</Button>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <StatTile label="Tasks done" value={`${done}/${pd.tasks.length}`} tone={pd.tasks.length > 0 && done === pd.tasks.length ? 'good' : undefined} />
        <StatTile label="Task hours" value={hours} />
        <StatTile label="Logged" value={`${minutes} min`} />
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Tasks</h2>
          {!addingTask && <Button onClick={() => setAddingTask(true)}>{isTeacher ? '+ Assign task' : '+ Add task'}</Button>}
        </div>
        {addingTask && <TaskForm studentId={student.id} date={date} subjects={cd.subjects} chapters={cd.chapters} isTeacher={isTeacher}
          onDone={async () => { setAddingTask(false); await pd.reload() }} onCancel={() => setAddingTask(false)} />}
        {pd.tasks.length === 0 && !addingTask && <Card><p className="text-sm">No tasks for this day.</p></Card>}
        <ul className="space-y-3">
          {pd.tasks.map(t => <TaskCard key={t.id} task={t} progress={pd.progress[t.id]} context={ctx(t)} viewDate={date} isTeacher={isTeacher} onChanged={pd.reload} />)}
        </ul>
      </section>

      {pd.earlier.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">Earlier tasks not finished</h2>
          <ul className="space-y-3">
            {pd.earlier.map(t => <TaskCard key={t.id} task={t} progress={pd.progress[t.id]} context={ctx(t)} viewDate={date} isTeacher={isTeacher} onChanged={pd.reload} />)}
          </ul>
        </section>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Study time</h2>
          {!addingSession && <Button variant="ghost" onClick={() => setAddingSession(true)}>+ Log time</Button>}
        </div>
        {addingSession && <SessionForm studentId={student.id} date={date} subjects={cd.subjects} chapters={cd.chapters} isTeacher={isTeacher}
          onDone={async () => { setAddingSession(false); await pd.reload() }} onCancel={() => setAddingSession(false)} />}
        {delSession.error && <Notice kind="error">{delSession.error}</Notice>}
        {pd.sessions.length === 0 && !addingSession && <p className="text-sm text-navy-500">Nothing logged for this day.</p>}
        <ul className="space-y-2">
          {pd.sessions.map(s => (
            <li key={s.id} className="flex items-start justify-between gap-2 rounded-xl border border-sky-200 bg-white p-3 text-sm">
              <div><div className="font-medium">{s.duration_minutes} min · {sessionLabel(s)}</div>{s.notes && <div className="text-navy-500">{s.notes}</div>}</div>
              {(isTeacher || s.source === 'student') && (
                <button className="text-xs underline" onClick={() => { if (window.confirm('Delete this entry?')) void delSession.run(null, s.id) }}>Delete</button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
