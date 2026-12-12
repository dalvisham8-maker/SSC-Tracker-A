import { Navigate, Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { Card, Notice } from '../components/ui/ui'

// Placeholder home screens. Dashboards are built in Phase 3.
export default function HomePage() {
  const { ctx } = useAuth()
  if (!ctx) return null
  if (ctx.role === 'student' && !ctx.student_id) return <Navigate to="/join" replace />
  if (ctx.role === 'teacher') {
    return (
      <Card className="space-y-2">
        <h2 className="text-lg font-semibold">Teacher home</h2>
        <p className="text-sm">Dashboard arrives in Phase 3.</p>
        <Link className="underline text-sm" to="/students">Manage students</Link>
      </Card>
    )
  }
  return (
    <Card className="space-y-2">
      <h2 className="text-lg font-semibold">Welcome, {ctx.full_name || 'student'}</h2>
      <Notice kind="success">Your account is linked to your teacher.</Notice>
      <p className="text-sm">Your dashboard arrives in Phase 3.</p>
    </Card>
  )
}
