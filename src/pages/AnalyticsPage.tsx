import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { supabase } from '../lib/supabase'
import { useStudent } from '../context/StudentContext'
import { useChapterData } from '../hooks/useChapterData'
import { useTestData } from '../hooks/useTestData'
import { chapterStats } from '../lib/stats'
import { addDays, todayISO } from '../lib/date'
import { COLORS, SERIES } from '../lib/chartColors'
import { useMistakeData } from '../hooks/useMistakeData'
import { revisionReasons } from '../lib/revision'
import { PASS_MARK, TONE_HEX, progressStatus } from '../lib/status'
import { Card, Notice } from '../components/ui/ui'
import { Select } from '../components/ui/inputs'

const h = 240

export default function AnalyticsPage() {
  const { student, studentId, isTeacher, loading: sLoading } = useStudent()
  const cd = useChapterData(studentId)
  const td = useTestData(studentId)
  const md = useMistakeData(studentId)
  const [subjectId, setSubjectId] = useState('')
  const [minutes, setMinutes] = useState<{ day: string; minutes: number }[]>([])

  useEffect(() => {
    if (!studentId) return
    const from = addDays(todayISO(), -13)
    supabase.from('study_sessions').select('session_date, duration_minutes').eq('student_id', studentId).gte('session_date', from)
      .then(({ data }) => {
        const byDay: Record<string, number> = {}
        for (let i = 0; i < 14; i++) byDay[addDays(from, i)] = 0
        for (const r of data ?? []) byDay[r.session_date as string] = (byDay[r.session_date as string] ?? 0) + (r.duration_minutes as number)
        setMinutes(Object.entries(byDay).map(([day, m]) => ({ day: day.slice(5), minutes: m })))
      })
  }, [studentId])

  if (sLoading || cd.loading || td.loading || md.loading) return <p className="p-4">Loading…</p>
  if (!student) return <Card><p>No student selected.</p>{isTeacher && <Link className="underline" to="/students">Go to Students</Link>}</Card>
  if (cd.error || td.error) return <Notice kind="error">{cd.error || td.error}</Notice>

  const stats = chapterStats(cd.subjects, cd.chapters, cd.progress, cd.completion)
  const passMark = Number(student.pass_percentage ?? PASS_MARK)
  const reasons = revisionReasons(td.tests, md.recurrence, passMark)
  const weakChapters = cd.chapters.filter(c => reasons[c.id])
  const subjectAvg = cd.subjects.map(sub => {
    const t = td.tests.filter(x => x.subject_id === sub.id && x.percentage !== null && x.verification_status !== 'unverified')
    return { sub, n: t.length, avg: t.length ? Math.round(t.reduce((a, x) => a + Number(x.percentage), 0) / t.length) : null }
  })
  const weakSubjects = subjectAvg.filter(x => x.avg !== null && x.avg < passMark)
  const improvement = cd.chapters.map(c => {
    const t = td.tests.filter(x => x.chapter_id === c.id && x.percentage !== null && x.verification_status !== 'unverified').sort((a, b) => a.test_date.localeCompare(b.test_date))
    if (t.length < 2) return null
    const diff = Math.round(Number(t[t.length - 1].percentage) - Number(t[t.length - 2].percentage))
    return { c, diff }
  }).filter((x): x is { c: typeof cd.chapters[number]; diff: number } => x !== null)
  const subjectBars = stats.bySubject.filter(s => s.total > 0).map(s => ({ name: s.subject.name, progress: s.percent }))

  // Verified or corrected marks only: unverified marks never move the trend lines.
  const counted = td.tests.filter(t => t.percentage !== null && t.verification_status !== 'unverified' && (!subjectId || t.subject_id === subjectId))
    .sort((a, b) => a.test_date.localeCompare(b.test_date))
  const unverifiedLeft = td.tests.filter(t => t.verification_status === 'unverified').length
  const trend = counted.map(t => ({ date: t.test_date.slice(5), percentage: Number(t.percentage), label: t.title || `Test ${t.test_number}` }))

  const chapterBars = cd.chapters.filter(c => !subjectId || c.subject_id === subjectId)
    .map(c => ({ name: c.chapter_no, full: c.name, stage: cd.completion[c.id]?.percent ?? 0 }))

  return (
    <div className="space-y-4">
      <div><h1 className="text-xl font-semibold">Performance Analysis</h1><p className="text-sm text-navy-500">{student.full_name}</p></div>
      <Select label="Subject" value={subjectId} onChange={setSubjectId}>
        <option value="">All subjects</option>
        {cd.subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </Select>

      <Card className="space-y-2">
        <h2 className="font-semibold">Where to focus</h2>
        <div className="text-sm">
          <div className="font-medium">Subjects needing attention</div>
          {weakSubjects.length === 0 ? <p className="text-navy-500">No subject is below the pass mark ({passMark}%) on checked marks.</p> :
            <ul>{weakSubjects.map(x => <li key={x.sub.id} className="text-red-700">❌ {x.sub.name}: average {x.avg}%</li>)}</ul>}
          <div className="mt-2 font-medium">Weak chapters</div>
          {weakChapters.length === 0 ? <p className="text-navy-500">None flagged.</p> :
            <ul>{weakChapters.map(c => <li key={c.id} className="text-orange-800">⟳ {c.chapter_no}. {c.name} — {reasons[c.id]}</li>)}</ul>}
          <div className="mt-2 font-medium">Improvement since the previous test</div>
          {improvement.length === 0 ? <p className="text-navy-500">Needs two checked tests in the same chapter.</p> :
            <ul>{improvement.map(x => <li key={x.c.id} className={x.diff >= 0 ? 'text-green-700' : 'text-red-700'}>{x.diff >= 0 ? '▲' : '▼'} {x.c.chapter_no}. {x.c.name}: {x.diff > 0 ? '+' : ''}{x.diff} points</li>)}</ul>}
        </div>
      </Card>

      <Card className="space-y-2">
        <h2 className="font-semibold">Syllabus progress by subject (%)</h2>
        {subjectBars.length === 0 ? <p className="text-sm">No chapters yet.</p> : (
          <div style={{ height: Math.max(h, subjectBars.length * 38) }}>
            <ResponsiveContainer>
              <BarChart data={subjectBars} layout="vertical" margin={{ left: 10, right: 20 }}>
                <CartesianGrid stroke={COLORS.grid} horizontal={false} />
                <XAxis type="number" domain={[0, 100]} /><YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11 }} />
                <Tooltip /><Bar dataKey="progress" name="Progress %">{subjectBars.map((b, i) => <Cell key={i} fill={TONE_HEX[progressStatus(b.progress).tone]} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card className="space-y-2">
        <h2 className="font-semibold">Test marks over time (%)</h2>
        {trend.length === 0 ? <p className="text-sm">No verified marks yet.</p> : (
          <div style={{ height: h }}>
            <ResponsiveContainer>
              <LineChart data={trend} margin={{ left: 0, right: 16 }}>
                <CartesianGrid stroke={COLORS.grid} /><XAxis dataKey="date" /><YAxis domain={[0, 100]} />
                <Tooltip formatter={(v) => `${v}%`} labelFormatter={(_l, p) => (p?.[0]?.payload?.label as string) ?? ''} />
                <Line type="monotone" dataKey="percentage" stroke={COLORS.navy} strokeWidth={2} dot={{ r: 4 }} name="Marks %" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
        <p className="text-xs text-navy-500">Only teacher-verified marks are plotted{unverifiedLeft > 0 ? ` (${unverifiedLeft} unverified result${unverifiedLeft > 1 ? 's are' : ' is'} left out)` : ''}. Pass mark {passMark}%.</p>
        {counted.length > 0 && (
          <ul className="grid grid-cols-2 gap-1 text-xs">
            {counted.slice(-6).map((t, i) => <li key={i} className={Number(t.percentage) >= passMark ? 'text-green-700' : 'text-red-700'}>{Number(t.percentage) >= passMark ? '✅ Passed' : '❌ Failed'} · {t.title || `Test ${t.test_number}`}: {Math.round(Number(t.percentage))}%</li>)}
          </ul>
        )}
      </Card>

      <Card className="space-y-2">
        <h2 className="font-semibold">Stage reached per chapter (%)</h2>
        {chapterBars.length === 0 ? <p className="text-sm">No chapters in this view.</p> : (
          <div style={{ height: h }}>
            <ResponsiveContainer>
              <BarChart data={chapterBars} margin={{ left: 0, right: 10 }}>
                <CartesianGrid stroke={COLORS.grid} vertical={false} /><XAxis dataKey="name" /><YAxis domain={[0, 100]} />
                <Tooltip labelFormatter={(_l, p) => (p?.[0]?.payload?.full as string) ?? ''} />
                <Bar dataKey="stage" name="Completion %">{chapterBars.map((c, i) => <Cell key={i} fill={TONE_HEX[progressStatus(c.stage).tone]} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
        <p className="text-xs text-navy-500">Colours: red not started, orange under 50%, yellow 50–99%, green mastered. The x-axis is the chapter number.</p>
      </Card>

      <Card className="space-y-2">
        <h2 className="font-semibold">Minutes studied, last 14 days</h2>
        <div style={{ height: h }}>
          <ResponsiveContainer>
            <BarChart data={minutes} margin={{ left: 0, right: 10 }}>
              <CartesianGrid stroke={COLORS.grid} vertical={false} /><XAxis dataKey="day" tick={{ fontSize: 10 }} /><YAxis />
              <Tooltip /><Legend /><Bar dataKey="minutes" fill={SERIES[1]} name="Minutes logged" />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="text-xs text-navy-500">Counts study time that was logged in the planner.</p>
      </Card>
    </div>
  )
}
