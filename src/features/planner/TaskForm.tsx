import { useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { useSubmit } from '../../hooks/useSubmit'
import { Button, Field, Notice } from '../../components/ui/ui'
import { Select, TextArea } from '../../components/ui/inputs'
import type { Chapter, Subject } from '../../types/app'

export default function TaskForm({ studentId, date, subjects, chapters, isTeacher, onDone, onCancel }: {
  studentId: string; date: string; subjects: Subject[]; chapters: Chapter[]; isTeacher: boolean
  onDone: () => Promise<void>; onCancel: () => void
}) {
  const [title, setTitle] = useState('')
  const [subjectId, setSubjectId] = useState('')
  const [chapterId, setChapterId] = useState('')
  const [target, setTarget] = useState('')
  const [questions, setQuestions] = useState('')
  const [revision, setRevision] = useState('')
  const [homework, setHomework] = useState('')
  const [deadline, setDeadline] = useState('')
  const [priority, setPriority] = useState('normal')
  const [localError, setLocalError] = useState<string | null>(null)

  const save = useSubmit(async () => {
    const { error } = await supabase.from('daily_tasks').insert({
      student_id: studentId, task_date: date, title: title.trim(),
      subject_id: subjectId || null, chapter_id: chapterId || null,
      daily_target: target.trim() || null, questions_target: questions.trim() ? Number(questions) : null,
      revision_task: revision.trim() || null, homework: homework.trim() || null,
      deadline: deadline || null, priority,
    })
    if (error) throw error
    await onDone()
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (title.trim().length < 1) return setLocalError('Give the task a title.')
    if (questions.trim() && !(Number.isInteger(Number(questions)) && Number(questions) >= 0)) return setLocalError('Questions target must be a whole number.')
    if (deadline && deadline < date) return setLocalError('The deadline cannot be before the task date.')
    setLocalError(null)
    void save.run(null)
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-xl border border-sky-200 bg-sky-50 p-3" noValidate>
      <h2 className="font-semibold">{isTeacher ? 'Assign a task' : 'Add your own task'}</h2>
      <Field id="tk-title" label="Task" value={title} maxLength={200} onChange={e => setTitle(e.target.value)} />
      <Select label="Subject (optional)" value={subjectId} onChange={v => { setSubjectId(v); setChapterId('') }}>
        <option value="">Not specific</option>
        {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </Select>
      {subjectId && (
        <Select label="Chapter (optional)" value={chapterId} onChange={setChapterId}>
          <option value="">Not specific</option>
          {chapters.filter(c => c.subject_id === subjectId).map(c => <option key={c.id} value={c.id}>{c.chapter_no}. {c.name}</option>)}
        </Select>
      )}
      <TextArea label="Daily target (optional)" rows={2} value={target} onChange={setTarget} max={1000} />
      <div className="grid grid-cols-2 gap-3">
        <Field id="tk-q" label="Questions target" inputMode="numeric" value={questions} onChange={e => setQuestions(e.target.value)} />
        <Select label="Priority" value={priority} onChange={setPriority}>
          <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option>
        </Select>
      </div>
      <TextArea label="Revision task (optional)" rows={2} value={revision} onChange={setRevision} max={1000} />
      <TextArea label="Homework (optional)" rows={2} value={homework} onChange={setHomework} max={1000} />
      <Field id="tk-dl" label="Deadline (optional)" type="date" value={deadline} onChange={e => setDeadline(e.target.value)} />
      {(localError || save.error) && <Notice kind="error">{localError || save.error}</Notice>}
      <div className="flex gap-2">
        <Button type="submit" loading={save.loading}>Save task</Button>
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  )
}
