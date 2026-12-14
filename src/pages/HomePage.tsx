import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { useStudent } from '../context/StudentContext'
import { useChapterData } from '../hooks/useChapterData'
import { useTestData } from '../hooks/useTestData'
import { useMistakeData } from '../hooks/useMistakeData'
import { PASS_MARK, TONE_HEX, testStatus } from '../lib/status'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { chapterStats } from '../lib/stats'
import { STAGES, STAGE_LABEL } from '../lib/stages'
import { daysUntil, formatDate, todayISO } from '../lib/date'
import { Badge, StatTile, StatusLegend, StatusProgress } from '../components/ui/bits'
import { Card, Notice } from '../components/ui/ui'
import ExamCountdown from '../features/dashboard/ExamCountdown'
import SelfStudyCard from '../features/dashboard/SelfStudyCard'
import WhileAway from '../features/dashboard/WhileAway'
import type { RoadmapPhase } from '../types/app'

// Dashboard. Chapter and exam figures only for now; test marks and mistakes arrive in the next update.
export default function HomePage() {
  const { ctx } = useAuth()
  const { student, studentId, isTeacher, loading, error, reload } = useStudent()
  const data = useChapterData(studentId)
  const td = useTestData(studentId)
  const md = useMistakeData(studentId)
  const [phases, setPhases] = useState<RoadmapPhase[]>([])

  useEffect(() => {
    supabase.from('roadmap_phases').select('id, name, start_date, end_date, focus').order('start_date')
      .then(({ data: rows }) => setPhases((rows ?? []) as RoadmapPhase[]))
  }, [])

  if (!ctx) return null
  if (ctx.role === 'student' && !ctx.student_id) return <Navigate to="/join" replace />
  if (loading || data.loading || td.loading || md.loading) return <p className="p-4">Loading…</p>
  if (error) return <Notice kind="error">{error}</Notice>

  if (!student) {
    return (
      <Card className="space-y-2">
        <h2 className="text-lg font-semibold">Welcome</h2>
        <p className="text-sm">Add your first student to begin.</p>
        <Link className="underline text-sm" to="/students">Go to Students</Link>
      </Card>
    )
  }
  if (data.error || td.error || md.error) return <Notice kind="error">{data.error || td.error || md.error}</Notice>

  const marked = td.tests.filter(t => t.percentage !== null)
  const verified = marked.filter(t => t.verification_status !== 'unverified')
  const unverifiedCount = marked.length - verified.length
  const avg = verified.length ? Math.round(verified.reduce((n, t) => n + (t.percentage ?? 0), 0) / verified.length) : null
  const latest = marked[0]
  const recs = Object.values(md.recurrence)
  const repeats = recs.filter(r => r.occurrences >= 2 && !r.all_resolved).length
  const high = recs.filter(r => r.severity === 'high_priority' && !r.all_resolved).length

  const stats = chapterStats(data.subjects, data.chapters, data.progress, data.completion)
  const passMark = Number(student.pass_percentage ?? PASS_MARK)
  const today = todayISO()
  const upcoming = td.tests.filter(t => testStatus(t, today, passMark).key === 'upcoming').sort((a, b) => a.test_date.localeCompare(b.test_date)).slice(0, 5)
  // Plain rule: overdue first, then higher priority, then textbook order. Never completed chapters.
  const candidates = data.chapters.filter(c => (data.completion[c.id]?.percent ?? 0) < 100)
  const rank = (c: typeof candidates[number]) => (c.target_date && c.target_date < today ? 0 : 1)
  const best = [...candidates].sort((a, b) => rank(a) - rank(b) || b.priority - a.priority || a.sort_order - b.sort_order)[0]
  const suggestion = best ? {
    chapter: best,
    reason: rank(best) === 0 ? 'It is past its deadline.' : best.priority === 3 ? 'It is marked high priority.' : 'It is next in textbook order.',
  } : null
  const pendingTests = td.tests.filter(t => ['upcoming', 'awaiting'].includes(testStatus(t, today, passMark).key)).length
  const pieData = [
    { name: 'Completed', value: stats.completed, color: TONE_HEX.green },
    { name: 'In progress', value: stats.inProgress, color: TONE_HEX.yellow },
    { name: 'Not started', value: stats.notStarted, color: TONE_HEX.red },
  ].filter(d => d.value > 0)
  const phase = phases.find(p => p.start_date <= today && today <= p.end_date)
  const title = isTeacher ? student.full_name : `Welcome, ${student.full_name.split(' ')[0]}`

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">{title}</h1>
        {student.self_study_mode && <div className="mt-1"><Badge tone="info">Self-Study Mode is on</Badge></div>}
      </div>

      <ExamCountdown key={student.id + (student.exam_date ?? '')} student={student} isTeacher={isTeacher} reload={reload} />

      {isTeacher && <WhileAway key={student.id} studentId={student.id} />}
      <SelfStudyCard student={student} isTeacher={isTeacher} reload={reload} />
      {suggestion && (
        <Card className="space-y-1">
          <div className="text-xs text-navy-500">Suggested next chapter (rule-based)</div>
          <div className="font-semibold">{suggestion.chapter.chapter_no}. {suggestion.chapter.name}</div>
          <p className="text-sm">{suggestion.reason}</p>
          <Link className="text-sm underline" to="/chapters">Open Chapter Tracker</Link>
        </Card>
      )}

      {phase && (
        <Card className="space-y-1">
          <div className="text-xs text-navy-500">Study roadmap · today</div>
          <div className="font-semibold">{phase.name}</div>
          <div className="text-xs text-navy-500">{formatDate(phase.start_date)} to {formatDate(phase.end_date)}</div>
          {phase.focus && <p className="text-sm">{phase.focus}</p>}
        </Card>
      )}


      <Card className="space-y-2">
        <h2 className="font-semibold">Tests and mistakes</h2>
        <div className="grid grid-cols-2 gap-3">
          <StatTile label="Verified average" value={avg === null ? '—' : `${avg}%`} tone={avg === null ? 'grey' : avg >= passMark ? 'green' : 'red'} hint={`${td.tests.length} test${td.tests.length === 1 ? '' : 's'} recorded`} />
          <StatTile label="Repeated mistakes" value={repeats} tone={high ? 'red' : repeats ? 'orange' : 'green'} hint={high ? `${high} high priority` : 'not yet resolved'} />
        </div>
        {latest && <div className="flex items-center gap-2 text-sm">Latest test: <Badge tone={testStatus(latest, today, passMark).tone} icon={testStatus(latest, today, passMark).icon}>{testStatus(latest, today, passMark).label} · {Math.round(Number(latest.percentage))}%</Badge></div>}
        {unverifiedCount > 0 && <p className="text-xs text-navy-500">{unverifiedCount} student-entered result{unverifiedCount > 1 ? 's are' : ' is'} unverified and not in the average.</p>}
        <div className="flex flex-wrap gap-4 text-sm"><Link className="underline" to="/tests">Test &amp; Results</Link><Link className="underline" to="/mistakes">Mistake Tracker</Link><Link className="underline" to="/analytics">Performance Analysis</Link></div>
      </Card>

      {stats.total === 0 ? (
        <Card className="space-y-1">
          <p className="text-sm">{isTeacher ? 'No chapters yet. Add the textbook chapters to start tracking.' : 'Your teacher has not added chapters yet.'}</p>
          <Link className="underline text-sm" to="/chapters">Open Chapters</Link>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <StatTile label="Total subjects" value={data.subjects.length} />
            <StatTile label="Total chapters" value={stats.total} />
            <StatTile label="Completed" value={stats.completed} tone={stats.completed > 0 ? 'green' : 'grey'} hint="all topics ticked" />
            <StatTile label="In progress" value={stats.inProgress} tone={stats.inProgress > 0 ? 'yellow' : 'grey'} />
            <StatTile label="Not started" value={stats.notStarted} tone={stats.notStarted > 0 ? 'red' : 'green'} />
            <StatTile label="Overdue" value={stats.overdue} tone={stats.overdue > 0 ? 'red' : 'green'} hint="past deadline" />
            <StatTile label="Tests conducted" value={marked.length} tone={marked.length > 0 ? 'blue' : 'grey'} />
            <StatTile label="Tests pending" value={pendingTests} tone={pendingTests > 0 ? 'purple' : 'grey'} hint="scheduled or awaiting marks" />
          </div>

          <Card className="space-y-2">
            <div className="flex items-baseline justify-between">
              <h2 className="font-semibold">Syllabus completion</h2>
              <span className="text-xl font-semibold">{stats.completionPercent}%</span>
            </div>
            <StatusProgress percent={stats.completionPercent} label="Syllabus completion" />
            <p className="text-xs text-navy-500">Average of each chapter’s topic completion. Chapters with no topics yet use their learning stage.</p>
          </Card>

          <Card className="space-y-2">
            <h2 className="font-semibold">Chapters by status</h2>
            <div className="h-44" role="img" aria-label={`Chapter status: ${stats.completed} completed, ${stats.inProgress} in progress, ${stats.notStarted} not started`}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={40} outerRadius={70} paddingAngle={2}>
                    {pieData.map(d => <Cell key={d.name} fill={d.color} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ul className="text-sm">
              {pieData.map(d => <li key={d.name} className="flex justify-between py-0.5"><span><span aria-hidden style={{ color: d.color }}>●</span> {d.name}</span><span className="font-medium">{d.value}</span></li>)}
            </ul>
          </Card>

          {isTeacher && stats.awaitingApproval > 0 && (
            <Link to="/chapters?filter=approval" className="block rounded-xl border border-purple-300 bg-purple-50 p-3 text-sm font-medium text-purple-800">
              {stats.awaitingApproval} chapter{stats.awaitingApproval > 1 ? 's' : ''} waiting for your approval →
            </Link>
          )}
          {!isTeacher && stats.overdue > 0 && (
            <Link to="/chapters?filter=overdue" className="block rounded-xl border border-red-300 bg-red-50 p-3 text-sm font-medium text-crit">
              {stats.overdue} chapter{stats.overdue > 1 ? 's are' : ' is'} past the deadline →
            </Link>
          )}

          <Card className="space-y-3">
            <div className="flex items-center justify-between"><h2 className="font-semibold">By subject</h2><Link className="text-sm underline" to="/subjects">My Subjects</Link></div>
            {stats.bySubject.filter(s => s.total > 0).map(s => (
              <Link key={s.subject.id} to={`/chapters?subject=${s.subject.id}`} className="block space-y-1">
                <div className="text-sm font-medium">{s.subject.name}</div>
                <StatusProgress percent={s.percent} label={s.subject.name} detail={`${s.completed}/${s.total} completed`} />
              </Link>
            ))}
          </Card>

          {upcoming.length > 0 && (
            <Card className="space-y-2">
              <h2 className="font-semibold">Upcoming tests</h2>
              <ul className="space-y-1.5 text-sm">
                {upcoming.map(t => (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>{t.title || `Test ${t.test_number}`} · {data.subjects.find(x => x.id === t.subject_id)?.name}</span>
                    <Badge tone="blue">{daysUntil(t.test_date) === 0 ? 'Today' : `In ${daysUntil(t.test_date)} day${daysUntil(t.test_date) === 1 ? '' : 's'}`} · {formatDate(t.test_date)}</Badge>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <StatusLegend />

          <Card className="space-y-1">
            <h2 className="font-semibold">Learning stages (separate from completion)</h2>
            <ul className="text-sm">
              {STAGES.map(s => (
                <li key={s} className="flex justify-between py-0.5"><span>{STAGE_LABEL[s]}</span><span className="font-medium">{stats.byStage[s]}</span></li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </div>
  )
}
