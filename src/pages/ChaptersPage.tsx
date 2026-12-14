import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useStudent } from '../context/StudentContext'
import { useChapterData } from '../hooks/useChapterData'
import { chapterStats } from '../lib/stats'
import { todayISO } from '../lib/date'
import { StatusLegend, StatusProgress } from '../components/ui/bits'
import { useTestData } from '../hooks/useTestData'
import { useMistakeData } from '../hooks/useMistakeData'
import { revisionReasons } from '../lib/revision'
import { PASS_MARK } from '../lib/status'
import { Button, Card, Notice } from '../components/ui/ui'
import ChapterCard from '../features/chapters/ChapterCard'
import ChapterForm from '../features/chapters/ChapterForm'
import SubjectForm from '../features/chapters/SubjectForm'

type Filter = 'all' | 'approval' | 'overdue' | 'notstarted' | 'completed' | 'mastered' | 'revision'
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All chapters' },
  { value: 'approval', label: 'Waiting for approval' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'notstarted', label: 'Not started' },
  { value: 'completed', label: 'Completed' },
  { value: 'mastered', label: 'Mastered (teacher-verified)' },
  { value: 'revision', label: 'Needs revision' },
]

export default function ChaptersPage() {
  const { student, studentId, isTeacher, loading: studentLoading } = useStudent()
  const data = useChapterData(studentId)
  const td = useTestData(studentId)
  const md = useMistakeData(studentId)
  const [params, setParams] = useSearchParams()
  const [adding, setAdding] = useState<string | null>(null) // subject id whose "add chapter" form is open

  const raw = params.get('filter')
  const filter: Filter = FILTERS.some(f => f.value === raw) ? (raw as Filter) : 'all'

  if (studentLoading || data.loading || td.loading || md.loading) return <p className="p-4">Loading…</p>
  if (!student) {
    return (
      <Card>
        <p>{isTeacher ? 'Add a student first, then you can track her chapters.' : 'Your account is not linked to a student record yet.'}</p>
        {isTeacher && <Link className="mt-2 inline-block underline" to="/students">Go to Students</Link>}
      </Card>
    )
  }
  if (data.error || td.error || md.error) return <Notice kind="error">{data.error || td.error || md.error}</Notice>
  const passMark = Number(student.pass_percentage ?? PASS_MARK)
  const reasons = revisionReasons(td.tests, md.recurrence, passMark)

  const stats = chapterStats(data.subjects, data.chapters, data.progress, data.completion)
  const today = todayISO()

  function show(chapterId: string, targetDate: string | null): boolean {
    const p = data.progress[chapterId]
    const stage = p?.stage ?? 'not_started'
    const pct = data.completion[chapterId]?.percent ?? 0
    switch (filter) {
      case 'approval': return p?.approval_status === 'pending'
      case 'overdue': return Boolean(targetDate && targetDate < today && pct < 100)
      case 'notstarted': return pct <= 0
      case 'completed': return pct >= 100
      case 'mastered': return stage === 'mastered'
      case 'revision': return Boolean(reasons[chapterId])
      default: return true
    }
  }

  const maxSort = data.subjects.reduce((m, s) => Math.max(m, s.sort_order), 0)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Chapter Tracker</h1>
          <p className="text-sm text-navy-500">{student.full_name} · {stats.completed} of {stats.total} completed · overall progress {stats.completionPercent}%</p>
        </div>
        <label className="text-sm">
          <span className="sr-only">Filter chapters</span>
          <select value={filter} onChange={e => setParams(e.target.value === 'all' ? {} : { filter: e.target.value })}
            className="min-h-[44px] rounded-lg border border-sky-200 bg-white px-3">
            {FILTERS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
        </label>
      </div>

      <p className="rounded-lg bg-sky-100 p-3 text-xs text-navy-700">
        A chapter is <strong>Completed</strong> when every topic is ticked. <strong>Mastered</strong> is separate: it needs practice, corrections, revision and a teacher-verified test of at least 60%.
      </p>

      <StatusLegend />

      {data.subjects.map(subject => {
        const all = data.chapters.filter(c => c.subject_id === subject.id)
        const visible = all.filter(c => show(c.id, c.target_date))
        const subjectStats = stats.bySubject.find(x => x.subject.id === subject.id)
        if (filter !== 'all' && visible.length === 0) return null
        return (
          <details key={subject.id} open={filter !== 'all' || params.get('subject') === subject.id || undefined} className="rounded-xl border border-sky-200 bg-white p-3">
            <summary className="cursor-pointer list-none">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">{subject.name}</span>
                <span className="text-xs text-navy-500">{subjectStats?.completed ?? 0}/{all.length} completed</span>
              </div>
              <div className="mt-2"><StatusProgress percent={subjectStats?.percent ?? 0} label={`${subject.name} progress`} doneWord="Completed" /></div>
            </summary>

            <div className="mt-3 space-y-3">
              {all.length === 0 && (
                <p className="text-sm text-navy-500">
                  No chapters yet.{isTeacher ? ' Add the exact chapter names from the textbook below.' : ' Your teacher will add them.'}
                </p>
              )}
              <ul className="space-y-3">
                {visible.map(c => (
                  <ChapterCard key={c.id} chapter={c} progress={data.progress[c.id]} student={student}
                    isTeacher={isTeacher} revision={reasons[c.id] ?? null} onChanged={data.reload}
                    completion={data.completion[c.id]} topics={data.topics[c.id] ?? []} doneIds={data.doneTopics}
                    tests={td.tests.filter(t => t.chapter_id === c.id)} mistakeCount={md.mistakes.filter(m => m.chapter_id === c.id).length}
                    passMark={passMark} />
                ))}
              </ul>
              {isTeacher && filter === 'all' && (adding === subject.id ? (
                <ChapterForm subjectId={subject.id} nextSort={(all[all.length - 1]?.sort_order ?? 0) + 10}
                  onDone={async () => { setAdding(null); await data.reload() }} onCancel={() => setAdding(null)} />
              ) : (
                <Button variant="ghost" onClick={() => setAdding(subject.id)}>+ Add chapter</Button>
              ))}
            </div>
          </details>
        )
      })}

      {isTeacher && filter === 'all' && (
        <Card>
          <h2 className="mb-2 font-semibold">Add a subject</h2>
          <SubjectForm nextSort={maxSort + 10} onDone={data.reload} />
        </Card>
      )}
    </div>
  )
}
