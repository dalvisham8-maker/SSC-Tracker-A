import { Link } from 'react-router-dom'
import { useStudent } from '../context/StudentContext'
import { useChapterData } from '../hooks/useChapterData'
import { useTestData } from '../hooks/useTestData'
import { chapterStats } from '../lib/stats'
import { PASS_MARK, testStatus } from '../lib/status'
import { daysUntil, formatDate, todayISO } from '../lib/date'
import { Badge, StatusLegend, StatusProgress } from '../components/ui/bits'
import { Card, Notice } from '../components/ui/ui'

// One card per subject: how far along, marks so far, and the next test.
export default function SubjectsPage() {
  const { student, studentId, isTeacher, loading: sLoading } = useStudent()
  const cd = useChapterData(studentId)
  const td = useTestData(studentId)

  if (sLoading || cd.loading || td.loading) return <p className="p-4">Loading…</p>
  if (!student) return <Card><p>{isTeacher ? 'Add a student first.' : 'Your account is not linked to a student record yet.'}</p>{isTeacher && <Link className="underline" to="/students">Go to Students</Link>}</Card>
  if (cd.error || td.error) return <Notice kind="error">{cd.error || td.error}</Notice>

  const today = todayISO()
  const stats = chapterStats(cd.subjects, cd.chapters, cd.progress, cd.completion)
  const passMark = Number(student.pass_percentage ?? PASS_MARK)

  return (
    <div className="space-y-4">
      <div><h1 className="text-xl font-semibold">My Subjects</h1><p className="text-sm text-navy-500">{student.full_name} · tap a subject to see its chapters</p></div>
      <StatusLegend />
      {stats.bySubject.map(s => {
        const tests = td.tests.filter(t => t.subject_id === s.subject.id)
        const checked = tests.filter(t => t.percentage !== null && t.verification_status !== 'unverified')
        const avg = checked.length ? Math.round(checked.reduce((n, t) => n + Number(t.percentage), 0) / checked.length) : null
        const next = tests.filter(t => testStatus(t, today, passMark).key === 'upcoming').sort((a, b) => a.test_date.localeCompare(b.test_date))[0]
        const awaiting = tests.filter(t => ['awaiting', 'unverified'].includes(testStatus(t, today, passMark).key)).length
        return (
          <Link key={s.subject.id} to={`/chapters?subject=${s.subject.id}`} className="block">
            <Card className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold">{s.subject.name}</h2>
                <span className="text-xs underline">Open chapters ›</span>
              </div>
              {s.total === 0 ? <Badge tone="grey">No chapters added yet</Badge> : (
                <>
                  <StatusProgress percent={s.percent} label={`${s.subject.name} progress`} />
                  <div className="grid grid-cols-3 gap-2 text-center text-sm">
                    <div><div className="text-lg font-semibold">{s.total}</div><div className="text-xs text-navy-500">Chapters</div></div>
                    <div><div className="text-lg font-semibold text-green-700">{s.mastered}</div><div className="text-xs text-navy-500">Mastered</div></div>
                    <div><div className="text-lg font-semibold">{s.total - s.mastered}</div><div className="text-xs text-navy-500">Remaining</div></div>
                  </div>
                </>
              )}
              <div className="flex flex-wrap items-center gap-2 text-sm">
                {avg === null ? <Badge tone="grey">No checked marks yet</Badge>
                  : <Badge tone={avg >= passMark ? 'green' : 'red'} icon={avg >= passMark ? '✅' : '❌'}>Average {avg}% · {avg >= passMark ? 'Passing' : 'Below pass mark'}</Badge>}
                {next && <Badge tone="blue">Next test: {formatDate(next.test_date)} ({daysUntil(next.test_date) === 0 ? 'today' : `in ${daysUntil(next.test_date)} d`})</Badge>}
                {awaiting > 0 && <Badge tone="purple">{awaiting} awaiting marks / check</Badge>}
              </div>
            </Card>
          </Link>
        )
      })}
    </div>
  )
}
