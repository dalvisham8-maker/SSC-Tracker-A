import { Outlet } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { Button } from '../ui/ui'

export default function AppShell() {
  const { ctx, signOut } = useAuth()
  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between bg-navy-900 px-4 py-3 text-white">
        <div>
          <div className="font-semibold">SSC Study Tracker</div>
          <div className="text-xs opacity-80">{ctx?.full_name || 'Signed in'} · {ctx?.role}</div>
        </div>
        <Button variant="ghost" onClick={() => void signOut()} className="!text-navy-900">Sign out</Button>
      </header>
      <main className="mx-auto max-w-3xl p-4"><Outlet /></main>
    </div>
  )
}
