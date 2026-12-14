import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useStudent } from '../context/StudentContext'
import { useChapterData } from '../hooks/useChapterData'
import { useTestData } from '../hooks/useTestData'
import { PASS_MARK, testStatus, type TestStatusKey } from '../lib/status'
import { todayISO } from '../lib/date'
import { Badge, StatTile, StatusLegend } from '../components/ui/bits'
import { Button, Card, Notice } from '../components/ui/ui'
import TestForm from '../features/tests/TestForm'
import TestCard from '../features/tests/TestCard'

type Filter = 'all' | TestStatusKey
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All tests' },
  { value: 'upcoming', label: 'Scheduled (upcoming)' },
  { value: 'awaiting', label: 'Awaiting marks' },
  { value: 'unverified', label: 'Submitted, awaiting teacher check' },
  { value: 'passed', label: 'Passed' },
  { value: 'failed', label: 'Failed' },
]

export default function TestsPage() {
  const { ctx } = useAuth()
  const { student, studentId, isTeacher, loading: sLoading } = useStudent()
  const cd = useChapterData(studentId)
  const td = useTestData(studentId)
  const [adding, setAdding] = useState(false)
  const [subjectFilter, setSubjectFilter] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  if (sLoading || cd.loading || td.loading) return <p className="p-4">Loading…</p>
  if (!student) {
    return <Card><p>{isTeacher ? 'Add a student first.' : 'Your account is not linked to a student record yet.'}</p>
      {isTeacher && <Link className="mt-2 inline-block underline" to="/students">Go to Students</Link>}</Card>
  }
  if (cd.error || td.error) return <Notice kind="error">{cd.error || td.error}</Notice>

  const today = todayISO()
  const subjectName = (id: string) => cd.subjects.find(s => s.id === id)?.name ?? 'Subject'
  const chapterLabel = (id: string | null) => {
    const c = cd.chapters.find(x => x.id === id)
    return c ? `${c.chapter_no}. ${c.name}` : null
  }

  const passMark = Number(student.pass_percentage ?? PASS_MARK)
  const withStatus = td.tests.map(t => ({ t, st: testStatus(t, today, passMark) }))
  const count = (k: TestStatusKey) => withStatus.filter(x => x.st.key === k).length
  const checked = td.tests.filter(t => t.percentage !== null && t.verification_status !== 'unverified')
  const avg = checked.length ? Math.round(checked.reduce((n, t) => n + Number(t.percentage), 0) / checked.length) : null
  const shown = withStatus.filter(x => (!subjectFilter || x.t.subject_id === subjectFilter) && (filter === 'all' || x.st.key === filter))
  const reload = async () => { await td.reload() }

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Tests &amp; Results</h1>
          <p className="text-sm text-navy-500">{student.full_name}</p>
        </div>
        {!adding && <Button onClick={() => setAdding(true)} disabled={cd.subjects.length === 0}>+ Add test</Button>}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <StatTile label="Scheduled" value={count('upcoming')} tone={count('upcoming') ? 'blue' : 'grey'} hint="upcoming tests" />
        <StatTile label="Awaiting marks / check" value={count('awaiting') + count('unverified')} tone={count('awaiting') + count('unverified') ? 'purple' : 'grey'} />
        <StatTile label="Passed" value={count('passed')} tone={count('passed') ? 'green' : 'grey'} />
        <StatTile label="Failed" value={count('failed')} tone={count('failed') ? 'red' : 'grey'} />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        Average of checked tests:
        {avg === null ? <Badge tone="grey">No data yet</Badge> : <Badge tone={avg >= passMark ? 'green' : 'red'} icon={avg >= passMark ? '✅' : '❌'}>{avg}% · {avg >= passMark ? 'Passing' : 'Below pass mark'}</Badge>}
      </div>

      {count('unverified') > 0 && (
        <Notice kind="info">
          {count('unverified')} result{count('unverified') > 1 ? 's were' : ' was'} entered by the student and {count('unverified') > 1 ? 'are' : 'is'} waiting for the teacher. {isTeacher ? 'Please check them below.' : 'Your teacher will check them.'}
          {' '}They are not counted in the average.
        </Notice>
      )}

      <p className="rounded-lg bg-sky-100 p-3 text-xs text-navy-700">
        Pass mark: <strong>{passMark}%</strong>. The first test of a chapter is the <strong>diagnostic</strong>: it shows the starting point, not a final grade. Only teacher-checked marks count toward mastery.
      </p>
      <StatusLegend />

      {adding && ctx && (
        <TestForm studentId={student.id} subjects={cd.subjects} chapters={cd.chapters} isTeacher={isTeacher}
          onDone={async () => { setAdding(false); await td.reload() }} onCancel={() => setAdding(false)} />
      )}

      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm"><span className="sr-only">Filter by status</span>
          <select value={filter} onChange={e => setFilter(e.target.value as Filter)} className="min-h-[44px] w-full rounded-lg border border-sky-200 bg-white px-3">
            {FILTERS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select></label>
        <label className="block text-sm"><span className="sr-only">Filter by subject</span>
          <select value={subjectFilter} onChange={e => setSubjectFilter(e.target.value)} className="min-h-[44px] w-full rounded-lg border border-sky-200 bg-white px-3">
            <option value="">All subjects</option>
            {cd.subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></label>
      </div>

      {shown.length === 0 ? (
        <Card><p className="text-sm">{td.tests.length === 0 ? (isTeacher ? 'No tests yet. Add the first test to set the diagnostic baseline.' : 'No tests yet. Add a test you have taken, or wait for your teacher to add one.') : 'No tests match these filters.'}</p></Card>
      ) : (
        <ul className="space-y-3">
          {shown.map(({ t }) => (
            <TestCard key={t.id} test={t} all={td.tests} subjectName={subjectName(t.subject_id)} chapterLabel={chapterLabel(t.chapter_id)}
              isTeacher={isTeacher} myUserCreated={t.source === 'student'} passMark={passMark} onChanged={reload} />
          ))}
        </ul>
      )}
    </div>
  )
}
