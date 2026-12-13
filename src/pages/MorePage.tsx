import { Link } from 'react-router-dom'
import { useStudent } from '../context/StudentContext'
import { Card } from '../components/ui/ui'

export default function MorePage() {
  const { isTeacher } = useStudent()
  const items: [string, string, string][] = [
    ['/mistakes', 'Mistake register', 'Log mistakes and catch repeats'],
    ['/doubts', 'Doubts', isTeacher ? 'Answer her questions' : 'Ask your teacher a question'],
    ['/feedback', 'Teacher feedback', isTeacher ? 'After-session feedback and private notes' : 'What your teacher said after sessions'],
    ['/journal', 'Journal', 'Reflections, goals, notes and files'],
    ['/reports', 'Reports', 'Weekly, monthly, chapter and self-study reports (printable)'],
    ['/analytics', 'Charts', 'Marks, progress and study time'],
    ['/notifications', 'Notifications', 'Reminders and updates'],
    ['/history', 'Edit history', 'Who changed what, and when'],
    ...(isTeacher ? [['/students', 'Students', 'Create students and invite codes'] as [string, string, string]] : []),
  ]
  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold">More</h1>
      {items.map(([to, title, sub]) => (
        <Link key={to} to={to} className="block"><Card><div className="font-medium">{title}</div><div className="text-sm text-navy-500">{sub}</div></Card></Link>
      ))}
    </div>
  )
}
