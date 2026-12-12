import type { ReactNode } from 'react'
import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import type { Role } from '../../types/app'

export function FullPageMessage({ children }: { children: ReactNode }) {
  return <div className="grid min-h-screen place-items-center p-6 text-center">{children}</div>
}

// UI-level routing only. The database (RLS) is what actually protects the data.
export function RequireAuth() {
  const { session, ctx, loading } = useAuth()
  if (loading) return <FullPageMessage>Loading…</FullPageMessage>
  if (!session) return <Navigate to="/login" replace />
  if (!ctx) return <FullPageMessage>Loading your account…</FullPageMessage>
  return <Outlet />
}

export function RequireRole({ role }: { role: Role }) {
  const { ctx } = useAuth()
  if (!ctx?.role) return <Navigate to="/" replace />
  if (ctx.role !== role) return <Navigate to="/" replace />
  return <Outlet />
}
