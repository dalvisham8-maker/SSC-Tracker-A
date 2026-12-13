import { useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { useSubmit } from '../../hooks/useSubmit'
import { Button, Field, Notice } from '../../components/ui/ui'
import { Select, TextArea } from '../../components/ui/inputs'
import type { Chapter, Subject } from '../../types/app'

export default function SessionForm({ studentId, date, subjects, chapters, isTeacher, onDone, onCancel }: {
  studentId: string; date: string; subjects: Subject[]; chapters: Chapter[]; isTeacher: boolean
  onDone: () => Promise<void>; onCancel: () => void
}) {
  const [subjectId, setSubjectId] = useState('')
  const [chapterId, setChapterId] = useState('')
  const [minutes, setMinutes] = useState('')
  const [kind, setKind] = useState(isTeacher ? 'teacher_session' : 'self_study')
  const [notes, setNotes] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)

  const save = useSubmit(async () => {
    const { error } = await supabase.from('study_sessions').insert({
      student_id: studentId, session_date: date, subject_id: subjectId || null, chapter_id: chapterId || null,
      duration_minutes: Number(minutes), session_kind: kind, notes: notes.trim() || null,
    })
    if (error) throw error
    await onDone()
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const m = Number(minutes)
    if (!Number.isInteger(m) || m < 1 || m > 1440) return setLocalError('Enter the minutes studied (1 to 1440).')
    setLocalError(null)
    void save.run(null)
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-xl border border-sky-200 bg-sky-50 p-3" noValidate>
      <h2 className="font-semibold">Log study time</h2>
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
      <div className="grid grid-cols-2 gap-3">
        <Field id="ss-min" label="Minutes" inputMode="numeric" value={minutes} onChange={e => setMinutes(e.target.value)} />
        <Select label="Kind" value={kind} onChange={setKind}>
          <option value="self_study">Self-study</option>
          <option value="revision">Revision</option>
          <option value="practice">Practice</option>
          {isTeacher && <option value="teacher_session">Teacher session</option>}
        </Select>
      </div>
      <TextArea label="Notes (optional)" rows={2} value={notes} onChange={setNotes} />
      {(localError || save.error) && <Notice kind="error">{localError || save.error}</Notice>}
      <div className="flex gap-2">
        <Button type="submit" loading={save.loading}>Save</Button>
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  )
}
