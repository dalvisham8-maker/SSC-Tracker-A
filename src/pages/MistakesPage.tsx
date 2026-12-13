import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useStudent } from '../context/StudentContext'
import { useChapterData } from '../hooks/useChapterData'
import { useTestData } from '../hooks/useTestData'
import { recurrenceKey, useMistakeData } from '../hooks/useMistakeData'
import { StatTile } from '../components/ui/bits'
import { Button, Card, Notice } from '../components/ui/ui'
import MistakeForm from '../features/mistakes/MistakeForm'
import MistakeCard from '../features/mistakes/MistakeCard'

type Filter = 'all' | 'repeated' | 'open' | 'resolved'

export default function MistakesPage() {
  const { student, studentId, isTeacher, loading: sLoading } = useStudent()
  const cd = useChapterData(studentId)
  const td = useTestData(studentId)
  const md = useMistakeData(studentId)
  const [adding, setAdding] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')

  if (sLoading || cd.loading || td.loading || md.loading) return <p className="p-4">Loading…</p>
  if (!student) {
    return <Card><p>{isTeacher ? 'Add a student first.' : 'Your account is not linked to a student record yet.'}</p>
      {isTeacher && <Link className="mt-2 inline-block underline" to="/students">Go to Students</Link>}</Card>
  }
  if (cd.error || td.error || md.error) return <Notice kind="error">{cd.error || td.error || md.error}</Notice>

  const recs = Object.values(md.recurrence)
  const activeRepeats = recs.filter(r => r.occurrences >= 2 && !r.all_resolved)
  const high = recs.filter(r => r.severity === 'high_priority' && !r.all_resolved).length
  const open = md.mistakes.filter(m => m.resolution_status !== 'resolved').length
  const recOf = (m: { subject_id: string; chapter_id: string; mistake_code: string }) =>
    md.recurrence[recurrenceKey(m.subject_id, m.chapter_id, m.mistake_code)]

  const shown = md.mistakes.filter(m => {
    if (filter === 'repeated') return (recOf(m)?.occurrences ?? 1) >= 2
    if (filter === 'open') return m.resolution_status !== 'resolved'
    if (filter === 'resolved') return m.resolution_status === 'resolved'
    return true
  })
  const subjectName = (id: string) => cd.subjects.find(s => s.id === id)?.name ?? 'Subject'
  const chapterLabel = (id: string) => { const c = cd.chapters.find(x => x.id === id); return c ? `${c.chapter_no}. ${c.name}` : 'Chapter' }

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Mistake register</h1>
          <p className="text-sm text-navy-500">{student.full_name}</p>
        </div>
        {!adding && <Button onClick={() => setAdding(true)} disabled={cd.chapters.length === 0}>+ Log mistake</Button>}
      </div>

      <div className="grid grid-cols-3 gap-3">
        <StatTile label="Open" value={open} />
        <StatTile label="Repeated" value={activeRepeats.length} tone={activeRepeats.length ? 'warn' : 'good'} />
        <StatTile label="High priority" value={high} tone={high ? 'crit' : 'good'} />
      </div>

      <p className="rounded-lg bg-sky-100 p-3 text-xs text-navy-700">
        First time: <strong>Logged</strong> · second time: <strong>AMBER</strong> · third: <strong>RED</strong> · fourth or more: <strong>HIGH PRIORITY</strong>.
        A repeat counts when it happens in a different test or on a different day. Doing it several times in one test counts once.
      </p>

      {cd.chapters.length === 0 && <Notice kind="info">Chapters must be added before mistakes can be logged.</Notice>}

      {adding && (
        <MistakeForm studentId={student.id} subjects={cd.subjects} chapters={cd.chapters} tests={td.tests} isTeacher={isTeacher}
          onDone={async () => { setAdding(false); await md.reload() }} onCancel={() => setAdding(false)} />
      )}

      <label className="block text-sm">
        <span className="sr-only">Filter mistakes</span>
        <select value={filter} onChange={e => setFilter(e.target.value as Filter)}
          className="min-h-[44px] w-full rounded-lg border border-sky-200 bg-white px-3">
          <option value="all">All mistakes</option>
          <option value="repeated">Repeated only</option>
          <option value="open">Not resolved</option>
          <option value="resolved">Resolved</option>
        </select>
      </label>

      {shown.length === 0 ? (
        <Card><p className="text-sm">{md.mistakes.length === 0 ? 'No mistakes logged yet. Logging them is how repeats get caught early.' : 'Nothing matches this filter.'}</p></Card>
      ) : (
        <ul className="space-y-3">
          {shown.map(m => (
            <MistakeCard key={m.id} mistake={m} rec={recOf(m)} subjectName={subjectName(m.subject_id)}
              chapterLabel={chapterLabel(m.chapter_id)} isTeacher={isTeacher} onChanged={md.reload} />
          ))}
        </ul>
      )}
    </div>
  )
}
