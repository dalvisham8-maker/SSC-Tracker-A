import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { useStudent } from '../context/StudentContext'
import { useChapterData } from '../hooks/useChapterData'
import { useSubmit } from '../hooks/useSubmit'
import { formatDate } from '../lib/date'
import { Badge } from '../components/ui/bits'
import { Button, Card, Notice } from '../components/ui/ui'
import { Select, TextArea } from '../components/ui/inputs'

interface Doubt {
  id: string; subject_id: string | null; chapter_id: string | null; question: string; status: 'open' | 'answered' | 'resolved'
  teacher_answer: string | null; answered_at: string | null; raised_during_self_study: boolean; created_at: string
}
const TONE = { open: 'warn', answered: 'info', resolved: 'good' } as const
const TEXT = { open: 'Waiting for teacher', answered: 'Answered', resolved: 'Resolved' } as const

export default function DoubtsPage() {
  const { student, studentId, isTeacher, loading: sLoading } = useStudent()
  const cd = useChapterData(studentId)
  const [doubts, setDoubts] = useState<Doubt[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [subjectId, setSubjectId] = useState('')
  const [chapterId, setChapterId] = useState('')
  const [question, setQuestion] = useState('')
  const [answers, setAnswers] = useState<Record<string, string>>({})

  const reload = useCallback(async () => {
    if (!studentId) { setLoading(false); return }
    const { data, error: e } = await supabase.from('doubts')
      .select('id, subject_id, chapter_id, question, status, teacher_answer, answered_at, raised_during_self_study, created_at')
      .eq('student_id', studentId).order('created_at', { ascending: false })
    if (e) setError(friendlyError(e)); else { setDoubts((data ?? []) as Doubt[]); setError(null) }
    setLoading(false)
  }, [studentId])
  useEffect(() => { setLoading(true); void reload() }, [reload])

  const ask = useSubmit(async () => {
    const { error: e } = await supabase.from('doubts').insert({
      student_id: studentId, subject_id: subjectId || null, chapter_id: chapterId || null, question: question.trim(),
    })
    if (e) throw e
    setAdding(false); setQuestion(''); setSubjectId(''); setChapterId('')
    await reload()
  })
  const answer = useSubmit(async (id: string) => {
    const { error: e } = await supabase.from('doubts').update({ teacher_answer: (answers[id] ?? '').trim() }).eq('id', id)
    if (e) throw e
    await reload()
  })
  const act = useSubmit(async (id: string, kind: 'resolve' | 'delete') => {
    const q = kind === 'resolve'
      ? supabase.from('doubts').update({ status: 'resolved' }).eq('id', id)
      : supabase.from('doubts').delete().eq('id', id)
    const { error: e } = await q
    if (e) throw e
    await reload()
  })

  if (sLoading || cd.loading || loading) return <p className="p-4">Loading…</p>
  if (!student) return <Card><p>{isTeacher ? 'Add a student first.' : 'Your account is not linked to a student record yet.'}</p>
    {isTeacher && <Link className="mt-2 inline-block underline" to="/students">Go to Students</Link>}</Card>
  if (error || cd.error) return <Notice kind="error">{error || cd.error}</Notice>

  const subjectName = (id: string | null) => cd.subjects.find(s => s.id === id)?.name
  const chapterName = (id: string | null) => { const c = cd.chapters.find(x => x.id === id); return c ? `${c.chapter_no}. ${c.name}` : undefined }
  const openCount = doubts.filter(d => d.status === 'open').length

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div><h1 className="text-xl font-semibold">Doubts</h1>
          <p className="text-sm text-navy-500">{student.full_name} · {openCount} waiting for the teacher</p></div>
        {!isTeacher && !adding && <Button onClick={() => setAdding(true)}>+ Ask a doubt</Button>}
      </div>

      {!isTeacher && adding && (
        <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50 p-3">
          <Select label="Subject (optional)" value={subjectId} onChange={v => { setSubjectId(v); setChapterId('') }}>
            <option value="">Not specific</option>
            {cd.subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
          {subjectId && <Select label="Chapter (optional)" value={chapterId} onChange={setChapterId}>
            <option value="">Not specific</option>
            {cd.chapters.filter(c => c.subject_id === subjectId).map(c => <option key={c.id} value={c.id}>{c.chapter_no}. {c.name}</option>)}
          </Select>}
          <TextArea label="Your question" rows={4} value={question} onChange={setQuestion} />
          {ask.error && <Notice kind="error">{ask.error}</Notice>}
          <div className="flex gap-2">
            <Button loading={ask.loading} disabled={!question.trim()} onClick={() => void ask.run('Doubt sent to your teacher.')}>Send doubt</Button>
            <Button variant="ghost" onClick={() => setAdding(false)}>Cancel</Button>
          </div>
        </div>
      )}
      {(answer.error || act.error) && <Notice kind="error">{answer.error || act.error}</Notice>}

      {doubts.length === 0 ? <Card><p className="text-sm">No doubts yet.</p></Card> : (
        <ul className="space-y-3">
          {doubts.map(d => (
            <li key={d.id} className="space-y-2 rounded-xl border border-sky-200 bg-white p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-navy-500">{formatDate(d.created_at.slice(0, 10))}{[subjectName(d.subject_id), chapterName(d.chapter_id)].filter(Boolean).length ? ' · ' : ''}{[subjectName(d.subject_id), chapterName(d.chapter_id)].filter(Boolean).join(' · ')}</div>
                <Badge tone={TONE[d.status]}>{TEXT[d.status]}</Badge>
              </div>
              {d.raised_during_self_study && <Badge tone="muted">Raised in Self-Study Mode</Badge>}
              <p className="whitespace-pre-wrap text-sm"><strong>Question:</strong> {d.question}</p>
              {d.teacher_answer && <p className="whitespace-pre-wrap rounded-lg bg-sky-50 p-2 text-sm"><strong>Teacher:</strong> {d.teacher_answer}</p>}
              {isTeacher && d.status !== 'resolved' && (
                <>
                  <TextArea label={d.teacher_answer ? 'Edit answer' : 'Your answer'} rows={3} max={3000}
                    value={answers[d.id] ?? d.teacher_answer ?? ''} onChange={v => setAnswers({ ...answers, [d.id]: v })} />
                  <Button loading={answer.loading} disabled={!(answers[d.id] ?? '').trim()} onClick={() => void answer.run('Answer sent.', d.id)}>Send answer</Button>
                </>
              )}
              <div className="flex gap-2">
                {!isTeacher && d.status === 'answered' && <Button variant="ghost" loading={act.loading} onClick={() => void act.run('Marked resolved.', d.id, 'resolve')}>Mark resolved</Button>}
                {(isTeacher || d.status === 'open') && <Button variant="ghost" onClick={() => { if (window.confirm('Delete this doubt?')) void act.run(null, d.id, 'delete') }}>Delete</Button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
