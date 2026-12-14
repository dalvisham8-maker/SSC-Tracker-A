import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { supabase } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { useStudent } from '../context/StudentContext'
import { useSubmit } from '../hooks/useSubmit'
import { formatDate } from '../lib/date'
import { BAND_TEXT, BAND_TONE, SEVERITY_TEXT, verificationText } from '../lib/bands'
import { COLORS } from '../lib/chartColors'
import { PASS_MARK } from '../lib/status'
import { Badge, StatTile } from '../components/ui/bits'
import { Button, Card, Notice } from '../components/ui/ui'
import { TextArea } from '../components/ui/inputs'
import { MISTAKE_TYPES, type MistakeSeverity, type VerificationStatus } from '../types/app'
import { REPORT_NAME } from './ReportsPage'

interface TestItem { title: string; subject?: string; chapter?: string; date: string; percentage: number; band: keyof typeof BAND_TEXT; verification: VerificationStatus; diagnostic: boolean }
interface Data {
  context?: { chapter: string; subject: string; stage: string; target_date: string | null }
  tasks?: { assigned: number; completed: number; partial: number; not_completed: number; not_updated: number; hours: number; questions_solved: number }
  study?: { minutes: number; sessions: number; self_study_minutes: number; by_subject: { subject: string; minutes: number }[] }
  tests?: { list: TestItem[]; verified_average: number | null; unverified_count: number } | TestItem[]
  mistakes?: { logged: number; by_type: { type: string; count: number }[]; active_repeats: { label: string; chapter: string; occurrences: number; severity: MistakeSeverity }[] }
  mistake_patterns?: { label: string; type: string; occurrences: number; severity: MistakeSeverity; resolved: boolean }[]
  chapters?: { total: number; mastered: number; overdue: number; average_progress: number; moved_in_period: number }
  doubts?: { raised: number; answered: number; open_now: number }
  feedback_entries?: number
  reflections?: number
  study_minutes?: number
  self_study?: { periods: number; list: { started: string; ended: string | null; note: string | null }[]; doubts_raised_during: number; mistakes_logged_by_student: number; marks_awaiting_verification: number }
}
interface Report { id: string; student_id: string; report_type: string; period_start: string; period_end: string; data: Data; teacher_recommendations: string | null; generated_at: string; chapter_id: string | null }

const typeLabel = (v: string) => MISTAKE_TYPES.find(([k]) => k === v)?.[1] ?? v

function TestTable({ items, showWhere, passMark }: { items: TestItem[]; showWhere: boolean; passMark: number }) {
  return (
    <ul className="space-y-2">
      {items.map((t, i) => (
        <li key={i} className="rounded-lg border border-sky-100 p-2 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">{t.title}{showWhere && t.subject ? ` · ${t.subject}` : ''}</span>
            <span className="font-semibold">{Math.round(t.percentage)}%</span>
          </div>
          {showWhere && t.chapter && <div className="text-xs text-navy-500">{t.chapter}</div>}
          <div className="mt-1 flex flex-wrap gap-1.5">
            <span className="text-xs text-navy-500">{formatDate(t.date)}</span>
            {t.verification === 'unverified' ? <Badge tone="purple" icon="⏳">Awaiting teacher check</Badge> : t.percentage >= passMark ? <Badge tone="green" icon="✅">Passed</Badge> : <Badge tone="red" icon="❌">Failed</Badge>}
            <Badge tone={BAND_TONE[t.band]} icon="">{BAND_TEXT[t.band]}</Badge>
            <Badge tone={t.verification === 'unverified' ? 'warn' : 'good'}>{verificationText(t.verification, false)}</Badge>
            {t.diagnostic && <Badge tone="info">Diagnostic</Badge>}
          </div>
        </li>
      ))}
    </ul>
  )
}

export default function ReportViewPage() {
  const { id } = useParams()
  const { students, isTeacher } = useStudent()
  const [r, setR] = useState<Report | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [rec, setRec] = useState('')

  const load = useCallback(async () => {
    const { data, error: e } = await supabase.from('weekly_reports')
      .select('id, student_id, report_type, period_start, period_end, data, teacher_recommendations, generated_at, chapter_id').eq('id', id ?? '').maybeSingle()
    if (e) setError(friendlyError(e))
    else if (!data) setError('Report not found.')
    else { setR(data as unknown as Report); setRec((data as { teacher_recommendations: string | null }).teacher_recommendations ?? ''); setError(null) }
    setLoading(false)
  }, [id])
  useEffect(() => { void load() }, [load])

  const saveRec = useSubmit(async () => {
    const { error: e } = await supabase.from('weekly_reports').update({ teacher_recommendations: rec.trim() || null }).eq('id', id ?? '')
    if (e) throw e
    await load()
  })

  if (loading) return <p className="p-4">Loading…</p>
  if (error || !r) return <div className="space-y-3"><Notice kind="error">{error ?? 'Report not found.'}</Notice><Link className="underline" to="/reports">Back to reports</Link></div>

  const d = r.data
  const passMark = Number(students.find(s => s.id === r.student_id)?.pass_percentage ?? PASS_MARK)
  const name = students.find(s => s.id === r.student_id)?.full_name ?? 'Student'
  const testsList: TestItem[] = Array.isArray(d.tests) ? d.tests : d.tests?.list ?? []
  const verified = testsList.filter(t => t.verification !== 'unverified')
  const improvement = r.report_type === 'chapter_improvement' && verified.length >= 2
    ? Math.round((verified[verified.length - 1].percentage - verified[0].percentage) * 10) / 10 : null

  return (
    <div className="space-y-4 report">
      <div className="no-print"><Link className="text-sm underline" to="/reports">‹ All reports</Link></div>
      <div>
        <h1 className="text-xl font-semibold">{REPORT_NAME[r.report_type] ?? 'Report'}</h1>
        <p className="text-sm text-navy-500">{name} · {formatDate(r.period_start)} to {formatDate(r.period_end)}</p>
        {d.context && <p className="text-sm">{d.context.subject} · {d.context.chapter}</p>}
        <p className="text-xs text-navy-500">Created {new Date(r.generated_at).toLocaleString('en-IN')}. Every figure comes from saved records.</p>
      </div>
      <div className="no-print flex gap-2">
        <Button onClick={() => window.print()}>Print / save as PDF</Button>
      </div>
      <p className="no-print text-xs text-navy-500">In the print window choose "Save as PDF" as the printer to get a PDF file.</p>

      {d.tasks && (
        <Card className="space-y-2">
          <h2 className="font-semibold">Tasks</h2>
          <div className="grid grid-cols-3 gap-2">
            <StatTile label="Assigned" value={d.tasks.assigned} />
            <StatTile label="Completed" value={d.tasks.completed} tone="good" />
            <StatTile label="Partly" value={d.tasks.partial} tone={d.tasks.partial ? 'warn' : undefined} />
            <StatTile label="Not done" value={d.tasks.not_completed} tone={d.tasks.not_completed ? 'crit' : undefined} />
            <StatTile label="Not updated" value={d.tasks.not_updated} />
            <StatTile label="Hours" value={d.tasks.hours} hint={`${d.tasks.questions_solved} questions solved`} />
          </div>
        </Card>
      )}

      {d.study && (
        <Card className="space-y-2">
          <h2 className="font-semibold">Study time</h2>
          <p className="text-sm">{d.study.minutes} minutes in {d.study.sessions} logged session{d.study.sessions === 1 ? '' : 's'}{d.study.self_study_minutes ? ` (${d.study.self_study_minutes} min in Self-Study Mode)` : ''}.</p>
          {d.study.by_subject.length > 0 && (
            <div style={{ height: Math.max(160, d.study.by_subject.length * 36) }}>
              <ResponsiveContainer>
                <BarChart data={d.study.by_subject} layout="vertical" margin={{ left: 10, right: 20 }}>
                  <CartesianGrid stroke={COLORS.grid} horizontal={false} /><XAxis type="number" /><YAxis type="category" dataKey="subject" width={110} tick={{ fontSize: 11 }} />
                  <Tooltip /><Bar dataKey="minutes" fill={COLORS.navy} name="Minutes" isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      )}

      {r.report_type === 'chapter_improvement' && (
        <Card className="space-y-2">
          <h2 className="font-semibold">Marks in this chapter</h2>
          {testsList.length === 0 ? <p className="text-sm">No marked tests for this chapter yet.</p> : (
            <>
              <div style={{ height: 200 }}>
                <ResponsiveContainer>
                  <LineChart data={testsList.map(t => ({ date: t.date.slice(5), percentage: t.percentage }))} margin={{ left: 0, right: 16 }}>
                    <CartesianGrid stroke={COLORS.grid} /><XAxis dataKey="date" /><YAxis domain={[0, 100]} /><Tooltip />
                    <Line type="monotone" dataKey="percentage" stroke={COLORS.navy} strokeWidth={2} dot={{ r: 4 }} name="Marks %" isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              {improvement !== null && <p className="text-sm font-medium">{improvement > 0 ? `Verified marks improved by ${improvement} points` : improvement < 0 ? `Verified marks are down by ${Math.abs(improvement)} points` : 'Verified marks are unchanged'} from the first to the latest verified test.</p>}
              {improvement === null && <p className="text-sm text-navy-500">Improvement is shown once there are two verified tests.</p>}
              <TestTable items={testsList} showWhere={false} passMark={passMark} />
            </>
          )}
          <p className="text-sm">Stage reached: <strong>{d.context?.stage?.replace(/_/g, ' ')}</strong> · {d.study_minutes ?? 0} minutes of logged study · {d.feedback_entries ?? 0} teacher feedback entr{d.feedback_entries === 1 ? 'y' : 'ies'}</p>
        </Card>
      )}

      {!Array.isArray(d.tests) && d.tests && r.report_type !== 'chapter_improvement' && (
        <Card className="space-y-2">
          <h2 className="font-semibold">Tests in this period</h2>
          <p className="text-sm">Verified average: <strong>{d.tests.verified_average === null ? 'none yet' : `${d.tests.verified_average}%`}</strong>{d.tests.unverified_count > 0 ? ` · ${d.tests.unverified_count} student-entered result${d.tests.unverified_count > 1 ? 's' : ''} not yet verified (not in the average)` : ''}</p>
          {d.tests.list.length === 0 ? <p className="text-sm">No marked tests in this period.</p> : <TestTable items={d.tests.list} showWhere passMark={passMark} />}
        </Card>
      )}

      {d.mistakes && (
        <Card className="space-y-2">
          <h2 className="font-semibold">Mistakes</h2>
          <p className="text-sm">{d.mistakes.logged} logged in this period{d.mistakes.by_type.length ? ': ' + d.mistakes.by_type.map(t => `${typeLabel(t.type)} ${t.count}`).join(', ') : ''}.</p>
          {d.mistakes.active_repeats.length > 0 && (
            <>
              <h3 className="text-sm font-medium">Repeated and not yet resolved</h3>
              <ul className="space-y-1 text-sm">
                {d.mistakes.active_repeats.map((m, i) => <li key={i}><strong>{m.label}</strong> · {m.chapter} · {m.occurrences} times · <Badge tone={m.severity === 'amber_warning' ? 'warn' : 'crit'}>{SEVERITY_TEXT[m.severity]}</Badge></li>)}
              </ul>
            </>
          )}
        </Card>
      )}
      {d.mistake_patterns && (
        <Card className="space-y-2">
          <h2 className="font-semibold">Mistake patterns in this chapter</h2>
          {d.mistake_patterns.length === 0 ? <p className="text-sm">No mistakes logged for this chapter.</p> : (
            <ul className="space-y-1 text-sm">
              {d.mistake_patterns.map((m, i) => <li key={i}><strong>{m.label}</strong> ({typeLabel(m.type)}) · {m.occurrences} time{m.occurrences > 1 ? 's' : ''} · {m.resolved ? 'resolved' : SEVERITY_TEXT[m.severity]}</li>)}
            </ul>
          )}
        </Card>
      )}

      {d.chapters && (
        <Card className="space-y-2">
          <h2 className="font-semibold">Chapters (as of {formatDate(r.generated_at.slice(0, 10))})</h2>
          <div className="grid grid-cols-2 gap-2">
            <StatTile label="Mastered" value={`${d.chapters.mastered}/${d.chapters.total}`} tone="good" />
            <StatTile label="Overall progress" value={`${d.chapters.average_progress}%`} />
            <StatTile label="Overdue" value={d.chapters.overdue} tone={d.chapters.overdue ? 'crit' : 'good'} />
            <StatTile label="Moved this period" value={d.chapters.moved_in_period} />
          </div>
        </Card>
      )}

      {d.doubts && (
        <Card className="space-y-1">
          <h2 className="font-semibold">Doubts, feedback and reflections</h2>
          <p className="text-sm">Doubts: {d.doubts.raised} raised, {d.doubts.answered} answered, {d.doubts.open_now} still open. Teacher feedback entries: {d.feedback_entries ?? 0}. Reflections written: {d.reflections ?? 0}.</p>
        </Card>
      )}

      {d.self_study && (
        <Card className="space-y-2">
          <h2 className="font-semibold">Self-Study Mode</h2>
          {d.self_study.periods === 0 ? <p className="text-sm">Self-Study Mode was not used in this period.</p> : (
            <>
              <ul className="space-y-1 text-sm">
                {d.self_study.list.map((p, i) => <li key={i}>{new Date(p.started).toLocaleDateString('en-IN')} to {p.ended ? new Date(p.ended).toLocaleDateString('en-IN') : 'still on'}{p.note ? ` · ${p.note}` : ''}</li>)}
              </ul>
              <p className="text-sm">Doubts raised during self-study: {d.self_study.doubts_raised_during}. Mistakes she logged herself: {d.self_study.mistakes_logged_by_student}. Marks waiting for your verification: <strong>{d.self_study.marks_awaiting_verification}</strong>.</p>
            </>
          )}
        </Card>
      )}

      <Card className="space-y-2">
        <h2 className="font-semibold">Teacher recommendations</h2>
        {isTeacher ? (
          <>
            <TextArea label="Write recommendations for the student" rows={4} max={5000} value={rec} onChange={setRec} />
            {saveRec.error && <Notice kind="error">{saveRec.error}</Notice>}
            {saveRec.success && <Notice kind="success">{saveRec.success}</Notice>}
            <div className="no-print"><Button loading={saveRec.loading} onClick={() => void saveRec.run('Saved.')}>Save recommendations</Button></div>
          </>
        ) : (
          <p className="whitespace-pre-wrap text-sm">{r.teacher_recommendations || 'Your teacher has not added recommendations yet.'}</p>
        )}
        {isTeacher && <p className="print-only whitespace-pre-wrap text-sm">{rec}</p>}
      </Card>
    </div>
  )
}
