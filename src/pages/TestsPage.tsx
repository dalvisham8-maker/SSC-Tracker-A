import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useStudent } from '../context/StudentContext'
import { useChapterData } from '../hooks/useChapterData'
import { useTestData } from '../hooks/useTestData'
import { BAND_TEXT, BAND_TONE } from '../lib/bands'
import { Badge, StatTile } from '../components/ui/bits'
import { Button, Card, Notice } from '../components/ui/ui'
import TestForm from '../features/tests/TestForm'
import TestCard from '../features/tests/TestCard'

export default function TestsPage() {
  const { ctx } = useAuth()
  const { student, studentId, isTeacher, loading: sLoading } = useStudent()
  const cd = useChapterData(studentId)
  const td = useTestData(studentId)
  const [adding, setAdding] = useState(false)
  const [subjectFilter, setSubjectFilter] = useState('')

  if (sLoading || cd.loading || td.loading) return <p className="p-4">Loading…</p>
  if (!student) {
    return <Card><p>{isTeacher ? 'Add a student first.' : 'Your account is not linked to a student record yet.'}</p>
      {isTeacher && <Link className="mt-2 inline-block underline" to="/students">Go to Students</Link>}</Card>
  }
  if (cd.error || td.error) return <Notice kind="error">{cd.error || td.error}</Notice>

  const subjectName = (id: string) => cd.subjects.find(s => s.id === id)?.name ?? 'Subject'
  const chapterLabel = (id: string | null) => {
    const c = cd.chapters.find(x => x.id === id)
    return c ? `${c.chapter_no}. ${c.name}` : null
  }

  const marked = td.tests.filter(t => t.percentage !== null)
  const verified = marked.filter(t => t.verification_status !== 'unverified')
  const unverifiedCount = marked.length - verified.length
  const avg = verified.length ? Math.round(verified.reduce((n, t) => n + (t.percentage ?? 0), 0) / verified.length) : null
  const latest = marked[0] // newest first
  const shown = td.tests.filter(t => !subjectFilter || t.subject_id === subjectFilter)
  const reload = async () => { await td.reload() }

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Tests</h1>
          <p className="text-sm text-navy-500">{student.full_name}</p>
        </div>
        {!adding && <Button onClick={() => setAdding(true)} disabled={cd.subjects.length === 0}>+ Add test</Button>}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <StatTile label="Tests recorded" value={td.tests.length} hint={`${marked.length} with marks`} />
        <StatTile label="Average (verified only)" value={avg === null ? '—' : `${avg}%`}
          tone={avg === null ? undefined : avg >= 60 ? 'good' : avg >= 40 ? 'warn' : 'crit'}
          hint={avg === null ? 'no verified marks yet' : `${verified.length} verified test${verified.length > 1 ? 's' : ''}`} />
      </div>

      {unverifiedCount > 0 && (
        <Notice kind="info">
          {unverifiedCount} result{unverifiedCount > 1 ? 's are' : ' is'} student-entered and unverified. {isTeacher ? 'Please verify them below.' : 'Your teacher will verify them.'}
          {' '}They are not counted in the verified average.
        </Notice>
      )}
      {latest?.band && (
        <div className="flex items-center gap-2 text-sm">Latest result: <Badge tone={BAND_TONE[latest.band]}>{BAND_TEXT[latest.band]}</Badge></div>
      )}

      <p className="rounded-lg bg-sky-100 p-3 text-xs text-navy-700">
        Bands: <strong>RED</strong> below 40% · <strong>AMBER</strong> 40–59% · <strong>GREEN</strong> 60–79% · <strong>STRONG</strong> 80% and above.
        The first test of a chapter is the <strong>diagnostic</strong>: it shows the starting point. Only teacher-verified marks count toward mastery.
      </p>

      {adding && ctx && (
        <TestForm studentId={student.id} subjects={cd.subjects} chapters={cd.chapters} isTeacher={isTeacher}
          onDone={async () => { setAdding(false); await td.reload() }} onCancel={() => setAdding(false)} />
      )}

      <label className="block text-sm">
        <span className="sr-only">Filter by subject</span>
        <select value={subjectFilter} onChange={e => setSubjectFilter(e.target.value)}
          className="min-h-[44px] w-full rounded-lg border border-sky-200 bg-white px-3">
          <option value="">All subjects</option>
          {cd.subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>

      {shown.length === 0 ? (
        <Card><p className="text-sm">No tests recorded yet.{' '}{isTeacher ? 'Add the first test to set the diagnostic baseline.' : 'Add a test you have taken, or wait for your teacher to add one.'}</p></Card>
      ) : (
        <ul className="space-y-3">
          {shown.map(t => (
            <TestCard key={t.id} test={t} all={td.tests} subjectName={subjectName(t.subject_id)} chapterLabel={chapterLabel(t.chapter_id)}
              isTeacher={isTeacher} myUserCreated={t.source === 'student'} onChanged={reload} />
          ))}
        </ul>
      )}
    </div>
  )
}
