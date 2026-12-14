import { useEffect } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useUnreadCount } from '../../hooks/useUnreadCount'
import { useAuth } from '../../context/AuthContext'
import { StudentProvider, useStudent } from '../../context/StudentContext'
import { Button } from '../ui/ui'

function Shell() {
  const { ctx, signOut } = useAuth()
  const { students, studentId, setStudentId, isTeacher } = useStudent()
  const { count, refresh } = useUnreadCount()

  // Create any reminders that are due (deadlines, tests, revision, goals). Safe to repeat: each one is created once.
  useEffect(() => {
    if (!studentId) return
    void supabase.rpc('generate_reminders', { p_student: studentId }).then(() => refresh())
  }, [studentId, refresh])

  const link = ({ isActive }: { isActive: boolean }) =>
    `flex-1 py-2 text-center text-xs sm:text-sm font-medium ${isActive ? 'text-navy-900 border-t-2 border-navy-900' : 'text-navy-500'}`

  return (
    <div className="min-h-screen pb-20">
      <header className="bg-navy-900 px-4 py-3 text-white">
        <div className="flex items-center justify-between">
          <div>
            <div className="font-semibold">SSC Study Tracker</div>
            <div className="text-xs opacity-80">{ctx?.full_name || 'Signed in'} · {ctx?.role}</div>
          </div>
          <div className="flex items-center gap-2">
            <Link to="/notifications" aria-label={`Notifications, ${count} unread`} className="relative rounded-lg bg-white px-3 py-2 text-sm font-medium text-navy-900">
              Alerts{count > 0 && <span className="ml-1 rounded-full bg-crit px-1.5 py-0.5 text-xs text-white">{count > 99 ? '99+' : count}</span>}
            </Link>
            <Button variant="ghost" onClick={() => void signOut()} className="!text-navy-900">Sign out</Button>
          </div>
        </div>
        {isTeacher && students.length > 0 && (
          <label className="mt-2 flex items-center gap-2 text-xs">
            <span>Viewing:</span>
            <select value={studentId ?? ''} onChange={e => setStudentId(e.target.value)}
              className="min-h-[36px] flex-1 rounded-lg bg-white px-2 text-navy-900">
              {students.map(s => <option key={s.id} value={s.id}>{s.full_name}</option>)}
            </select>
          </label>
        )}
      </header>
      <main className="mx-auto max-w-3xl p-4"><Outlet /></main>
      <nav className="fixed inset-x-0 bottom-0 flex border-t border-sky-200 bg-white" aria-label="Main">
        <NavLink to="/" end className={link}><span aria-hidden className="block text-lg leading-none">🏠</span>Home</NavLink>
        <NavLink to="/subjects" className={link}><span aria-hidden className="block text-lg leading-none">📚</span>Subjects</NavLink>
        <NavLink to="/chapters" className={link}><span aria-hidden className="block text-lg leading-none">📖</span>Chapters</NavLink>
        <NavLink to="/tests" className={link}><span aria-hidden className="block text-lg leading-none">📝</span>Tests</NavLink>
        <NavLink to="/more" className={link}><span aria-hidden className="block text-lg leading-none">☰</span>Menu</NavLink>
      </nav>
    </div>
  )
}

export default function AppShell() {
  return <StudentProvider><Shell /></StudentProvider>
}
