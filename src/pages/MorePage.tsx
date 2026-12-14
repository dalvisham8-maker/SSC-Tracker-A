import { Link } from 'react-router-dom'
import { useStudent } from '../context/StudentContext'
import { Card } from '../components/ui/ui'

export default function MorePage() {
  const { isTeacher } = useStudent()
  const main: [string, string, string, string][] = [
    ['/', '🏠', 'Dashboard', 'Where things stand today'],
    ['/subjects', '📚', 'My Subjects', 'Progress, average marks and next test for each subject'],
    ['/chapters', '📖', 'Chapter Tracker', 'Topics, completion and each chapter’s test'],
    ['/tests', '📝', 'Test & Results', 'Scheduled tests, marks and pass or fail'],
    ['/analytics', '📈', 'Performance Analysis', 'Marks, weak areas and improvement'],
    ['/mistakes', '🔍', 'Mistake Tracker', 'Log mistakes and catch repeats'],
    ['/notifications', '🔔', 'Notifications', 'Reminders and updates'],
    ['/profile', '⚙️', 'Profile & Settings', 'Name, password, exam date, pass mark'],
  ]
  const tools: [string, string, string][] = [
    ['/planner', 'Daily planner', 'Tasks and study sessions'],
    ['/doubts', 'Doubts', isTeacher ? 'Answer her questions' : 'Ask your teacher a question'],
    ['/feedback', 'Teacher feedback', isTeacher ? 'After-session feedback and private notes' : 'What your teacher said after sessions'],
    ['/journal', 'Journal', 'Reflections, goals, notes and files'],
    ['/reports', 'Reports', 'Weekly, monthly, chapter and self-study reports (printable)'],
    ['/history', 'Edit history', 'Who changed what, and when'],
    ...(isTeacher ? [['/students', 'Students', 'Create students and invite codes'] as [string, string, string]] : []),
  ]
  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold">Menu</h1>
      {main.map(([to, icon, title, sub], i) => (
        <Link key={to} to={to} className="block"><Card><div className="font-medium"><span aria-hidden>{icon}</span> {i + 1}. {title}</div><div className="text-sm text-navy-500">{sub}</div></Card></Link>
      ))}
      <h2 className="pt-2 text-sm font-semibold uppercase tracking-wide text-navy-500">Study tools</h2>
      {tools.map(([to, title, sub]) => (
        <Link key={to} to={to} className="block"><Card><div className="font-medium">{title}</div><div className="text-sm text-navy-500">{sub}</div></Card></Link>
      ))}
    </div>
  )
}
