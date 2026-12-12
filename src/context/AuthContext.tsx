import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import type { MyContext } from '../types/app'

interface AuthState {
  session: Session | null
  ctx: MyContext | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<void>
  signUp: (email: string, password: string, fullName: string) => Promise<{ needsConfirmation: boolean }>
  signOut: () => Promise<void>
  sendPasswordReset: (email: string) => Promise<void>
  updatePassword: (password: string) => Promise<void>
  refreshContext: () => Promise<void>
}

const AuthCtx = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [ctx, setCtx] = useState<MyContext | null>(null)
  const [loading, setLoading] = useState(true)

  const loadContext = useCallback(async (s: Session | null) => {
    if (!s) { setCtx(null); return }
    const { data, error } = await supabase.rpc('get_my_context')
    if (error) throw error
    setCtx(data as MyContext)
  }, [])

  useEffect(() => {
    let alive = true
    supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return
      setSession(data.session)
      try { await loadContext(data.session) } catch { /* shown by guards as signed-out state */ }
      if (alive) setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s)
      // Defer: never call supabase inside the auth callback synchronously.
      setTimeout(() => { loadContext(s).catch(() => setCtx(null)) }, 0)
    })
    return () => { alive = false; sub.subscription.unsubscribe() }
  }, [loadContext])

  const value = useMemo<AuthState>(() => ({
    session, ctx, loading,
    signIn: async (email, password) => {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      if (error) throw error
    },
    signUp: async (email, password, fullName) => {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(), password, options: { data: { full_name: fullName.trim() } },
      })
      if (error) throw error
      return { needsConfirmation: !data.session }
    },
    signOut: async () => { await supabase.auth.signOut(); setCtx(null) },
    sendPasswordReset: async (email) => {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      })
      if (error) throw error
    },
    updatePassword: async (password) => {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
    },
    refreshContext: () => loadContext(session),
  }), [session, ctx, loading, loadContext])

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>
}

export function useAuth() {
  const v = useContext(AuthCtx)
  if (!v) throw new Error('useAuth must be used inside AuthProvider')
  return v
}
