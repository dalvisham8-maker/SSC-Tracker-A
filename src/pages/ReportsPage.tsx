import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { useStudent } from '../context/StudentContext'
import { useChapterData } from '../hooks/useChapterData'
import { useSubmit } from '../hooks/useSubmit'
import { addDays, formatDate, todayISO } from '../lib/date'
import { Badge } from '../components/ui/bits'
import { Button, Card, Field, Notice } from '../components/ui/ui'
import { Select } from '../components/ui/inputs'

export const REPORT_NAME: Record<string, string> = {
  weekly: 'Weekly report', monthly: 'Monthly report', chapter_improvement: 'Chapter improvement report', self_study: 'Self-study summary',
}
interface Row { id: string; report_type: string; period_start: string; period_end: string; chapter_id: string | null; generated_at: string }

export default function ReportsPage() {
  const { student, studentId, isTeacher, loading: sLoading } = useStudent()
  const cd = useChapterData(studentId)
  const nav = useNavigate()
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [type, setType] = useState('weekly')
  const [start, setStart] = useState(addDays(todayISO(), -6))
  const [end, setEnd] = useState(todayISO())
  const [chapterId, setChapterId] = useState('')

  const load = useCallback(async () => {
    if (!studentId) { setLoading(false); return }
    const { data, error: e } = await supabase.from('weekly_reports')
      .select('id, report_type, period_start, period_end, chapter_id, generated_at').eq('student_id', studentId).order('generated_at', { ascending: false }).limit(60)
    if (e) setError(friendlyError(e)); else { setRows((data ?? []) as Row[]); setError(null) }
    setLoading(false)
  }, [studentId])
  useEffect(() => { setLoading(true); void load() }, [load])

  const gen = useSubmit(async () => {
    const { data, error: e } = await supabase.rpc('generate_report', {
      p_student: studentId, p_type: type, p_start: start, p_end: end, p_subject: null, p_chapter: type === 'chapter_improvement' ? chapterId : null,
    })
    if (e) throw e
    nav(`/reports/${data as string}`)
  })

  function pickType(v: string) {
    setType(v); setEnd(todayISO())
    setStart(addDays(todayISO(), v === 'weekly' ? -6 : v === 'chapter_improvement' ? -90 : -29))
  }

  if (sLoading || cd.loading || loading) return <p className="p-4">Loading…</p>
  if (!student) return <Card><p>No student selected.</p>{isTeacher && <Link className="underline" to="/students">Go to Students</Link>}</Card>
  if (error || cd.error) return <Notice kind="error">{error || cd.error}</Notice>

  const chapterName = (id: string | null) => { const c = cd.chapters.find(x => x.id === id); return c ? ` · ${c.chapter_no}. ${c.name}` : '' }
  const bad = !start || !end || end < start
  return (
    <div className="space-y-4">
      <div><h1 className="text-xl font-semibold">Reports</h1><p className="text-sm text-navy-500">{student.full_name}</p></div>
      <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50 p-3">
        <h2 className="font-semibold">Create a report</h2>
        <Select label="Type" value={type} onChange={pickType}>
          {Object.entries(REPORT_NAME).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
        {type === 'chapter_improvement' && (
          <Select label="Chapter" value={chapterId} onChange={setChapterId}>
            <option value="">Choose a chapter…</option>
            {cd.chapters.map(c => <option key={c.id} value={c.id}>{cd.subjects.find(s => s.id === c.subject_id)?.name} · {c.chapter_no}. {c.name}</option>)}
          </Select>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field id="rp-s" label="From" type="date" value={start} onChange={e => setStart(e.target.value)} />
          <Field id="rp-e" label="To" type="date" value={end} onChange={e => setEnd(e.target.value)} />
        </div>
        <p className="text-xs text-navy-500">Built only from what is saved in the app. Up to 92 days. Creating it again for the same period refreshes it.</p>
        {gen.error && <Notice kind="error">{gen.error}</Notice>}
        <Button loading={gen.loading} disabled={bad || (type === 'chapter_improvement' && !chapterId)} onClick={() => void gen.run(null)}>Create report</Button>
      </div>

      <h2 className="font-semibold">Saved reports</h2>
      {rows.length === 0 ? <Card><p className="text-sm">No reports yet.</p></Card> : (
        <ul className="space-y-2">
          {rows.map(r => (
            <li key={r.id}>
              <Link to={`/reports/${r.id}`} className="block rounded-xl border border-sky-200 bg-white p-3 text-sm">
                <div className="flex items-center justify-between gap-2"><span className="font-medium">{REPORT_NAME[r.report_type] ?? r.report_type}{chapterName(r.chapter_id)}</span><Badge tone="info">Open</Badge></div>
                <div className="text-xs text-navy-500">{formatDate(r.period_start)} to {formatDate(r.period_end)} · created {new Date(r.generated_at).toLocaleDateString('en-IN')}</div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
