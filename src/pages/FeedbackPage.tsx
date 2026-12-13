import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { useStudent } from '../context/StudentContext'
import { useChapterData } from '../hooks/useChapterData'
import { useSubmit } from '../hooks/useSubmit'
import { formatDate, todayISO } from '../lib/date'
import { Badge } from '../components/ui/bits'
import { Button, Card, Field, Notice } from '../components/ui/ui'
import { Select, TextArea } from '../components/ui/inputs'

interface Feedback {
  id: string; session_date: string; subject_id: string | null; chapter_id: string | null
  understood: string | null; not_understood: string | null; mistakes_observed: string | null
  explanation_given: string | null; homework_assigned: string | null; next_session_target: string | null
  follow_up_status: 'pending' | 'in_progress' | 'done' | 'not_needed'
}
interface PrivateNote { id: string; body: string; created_at: string }
const FOLLOW: Record<Feedback['follow_up_status'], string> = { pending: 'Follow-up pending', in_progress: 'Follow-up in progress', done: 'Follow-up done', not_needed: 'No follow-up needed' }
const FIELDS: [keyof Feedback, string][] = [
  ['understood', 'Understood'], ['not_understood', 'Not understood'], ['mistakes_observed', 'Mistakes observed'],
  ['explanation_given', 'Explanation given'], ['homework_assigned', 'Homework assigned'], ['next_session_target', 'Target for next session'],
]

export default function FeedbackPage() {
  const { student, studentId, isTeacher, loading: sLoading } = useStudent()
  const cd = useChapterData(studentId)
  const [items, setItems] = useState<Feedback[]>([])
  const [notes, setNotes] = useState<PrivateNote[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [date, setDate] = useState(todayISO())
  const [subjectId, setSubjectId] = useState('')
  const [chapterId, setChapterId] = useState('')
  const [vals, setVals] = useState<Record<string, string>>({})
  const [follow, setFollow] = useState('pending')
  const [noteBody, setNoteBody] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    if (!studentId) { setLoading(false); return }
    const f = await supabase.from('teacher_feedback')
      .select('id, session_date, subject_id, chapter_id, understood, not_understood, mistakes_observed, explanation_given, homework_assigned, next_session_target, follow_up_status')
      .eq('student_id', studentId).order('session_date', { ascending: false }).order('created_at', { ascending: false })
    // Private notes are only ever requested by the teacher (and the database hides them from everyone else).
    const n = isTeacher
      ? await supabase.from('teacher_private_notes').select('id, body, created_at').eq('student_id', studentId).order('created_at', { ascending: false })
      : { data: [], error: null }
    if (f.error || n.error) setError(friendlyError(f.error ?? n.error))
    else { setItems((f.data ?? []) as Feedback[]); setNotes((n.data ?? []) as PrivateNote[]); setError(null) }
    setLoading(false)
  }, [studentId, isTeacher])
  useEffect(() => { setLoading(true); void reload() }, [reload])

  const save = useSubmit(async () => {
    const row: Record<string, unknown> = {
      student_id: studentId, session_date: date, subject_id: subjectId || null, chapter_id: chapterId || null, follow_up_status: follow,
    }
    for (const [k] of FIELDS) row[k] = (vals[k] ?? '').trim() || null
    const { error: e } = await supabase.from('teacher_feedback').insert(row)
    if (e) throw e
    setAdding(false); setVals({}); setSubjectId(''); setChapterId('')
    await reload()
  })
  const setStatus = useSubmit(async (id: string, status: string) => {
    const { error: e } = await supabase.from('teacher_feedback').update({ follow_up_status: status }).eq('id', id)
    if (e) throw e
    await reload()
  })
  const del = useSubmit(async (id: string) => {
    const { error: e } = await supabase.from('teacher_feedback').delete().eq('id', id)
    if (e) throw e
    await reload()
  })
  const addNote = useSubmit(async () => {
    const { error: e } = await supabase.from('teacher_private_notes').insert({ student_id: studentId, body: noteBody.trim() })
    if (e) throw e
    setNoteBody('')
    await reload()
  })
  const delNote = useSubmit(async (id: string) => {
    const { error: e } = await supabase.from('teacher_private_notes').delete().eq('id', id)
    if (e) throw e
    await reload()
  })

  if (sLoading || cd.loading || loading) return <p className="p-4">Loading…</p>
  if (!student) return <Card><p>{isTeacher ? 'Add a student first.' : 'Your account is not linked to a student record yet.'}</p>
    {isTeacher && <Link className="mt-2 inline-block underline" to="/students">Go to Students</Link>}</Card>
  if (error || cd.error) return <Notice kind="error">{error || cd.error}</Notice>

  const subjectName = (id: string | null) => cd.subjects.find(s => s.id === id)?.name
  const chapterName = (id: string | null) => { const c = cd.chapters.find(x => x.id === id); return c ? `${c.chapter_no}. ${c.name}` : undefined }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!FIELDS.some(([k]) => (vals[k] ?? '').trim())) return setLocalError('Fill in at least one part of the feedback.')
    setLocalError(null)
    void save.run('Feedback saved.')
  }

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div><h1 className="text-xl font-semibold">Teacher feedback</h1><p className="text-sm text-navy-500">{student.full_name}</p></div>
        {isTeacher && !adding && <Button onClick={() => setAdding(true)}>+ Add feedback</Button>}
      </div>

      {isTeacher && adding && (
        <form onSubmit={onSubmit} className="space-y-3 rounded-xl border border-sky-200 bg-sky-50 p-3" noValidate>
          <h2 className="font-semibold">After-session feedback</h2>
          <Field id="fb-date" label="Session date" type="date" value={date} onChange={e => setDate(e.target.value)} />
          <Select label="Subject (optional)" value={subjectId} onChange={v => { setSubjectId(v); setChapterId('') }}>
            <option value="">Not specific</option>
            {cd.subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
          {subjectId && <Select label="Chapter (optional)" value={chapterId} onChange={setChapterId}>
            <option value="">Not specific</option>
            {cd.chapters.filter(c => c.subject_id === subjectId).map(c => <option key={c.id} value={c.id}>{c.chapter_no}. {c.name}</option>)}
          </Select>}
          {FIELDS.map(([k, label]) => <TextArea key={k} label={label} rows={2} max={3000} value={vals[k] ?? ''} onChange={v => setVals({ ...vals, [k]: v })} />)}
          <Select label="Follow-up" value={follow} onChange={setFollow}>
            {Object.entries(FOLLOW).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
          {(localError || save.error) && <Notice kind="error">{localError || save.error}</Notice>}
          <div className="flex gap-2"><Button type="submit" loading={save.loading}>Save feedback</Button><Button type="button" variant="ghost" onClick={() => setAdding(false)}>Cancel</Button></div>
        </form>
      )}

      {(setStatus.error || del.error) && <Notice kind="error">{setStatus.error || del.error}</Notice>}
      {items.length === 0 ? <Card><p className="text-sm">No feedback yet.</p></Card> : (
        <ul className="space-y-3">
          {items.map(f => (
            <li key={f.id} className="space-y-2 rounded-xl border border-sky-200 bg-white p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-medium">{formatDate(f.session_date)}</div>
                <Badge tone={f.follow_up_status === 'done' ? 'good' : f.follow_up_status === 'pending' ? 'warn' : 'info'}>{FOLLOW[f.follow_up_status]}</Badge>
              </div>
              {(f.subject_id || f.chapter_id) && <div className="text-xs text-navy-500">{[subjectName(f.subject_id), chapterName(f.chapter_id)].filter(Boolean).join(' · ')}</div>}
              {FIELDS.map(([k, label]) => f[k] ? <p key={k} className="text-sm"><strong>{label}:</strong> {f[k] as string}</p> : null)}
              {isTeacher && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <select aria-label="Follow-up status" value={f.follow_up_status} onChange={e => void setStatus.run(null, f.id, e.target.value)}
                    className="min-h-[44px] rounded-lg border border-sky-200 bg-white px-3 text-sm">
                    {Object.entries(FOLLOW).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                  <Button variant="ghost" onClick={() => { if (window.confirm('Delete this feedback?')) void del.run(null, f.id) }}>Delete</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {isTeacher && (
        <Card className="space-y-3">
          <h2 className="font-semibold">Private notes</h2>
          <p className="text-xs text-navy-500">Only you can see these. The student never can.</p>
          <TextArea label="New private note" rows={3} max={5000} value={noteBody} onChange={setNoteBody} />
          {(addNote.error || delNote.error) && <Notice kind="error">{addNote.error || delNote.error}</Notice>}
          <Button loading={addNote.loading} disabled={!noteBody.trim()} onClick={() => void addNote.run('Note saved.')}>Save private note</Button>
          <ul className="space-y-2">
            {notes.map(n => (
              <li key={n.id} className="rounded-lg bg-sky-50 p-3 text-sm">
                <div className="text-xs text-navy-500">{new Date(n.created_at).toLocaleDateString('en-IN')}</div>
                <p className="whitespace-pre-wrap">{n.body}</p>
                <button className="mt-1 text-xs underline" onClick={() => { if (window.confirm('Delete this note?')) void delNote.run(null, n.id) }}>Delete</button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}
