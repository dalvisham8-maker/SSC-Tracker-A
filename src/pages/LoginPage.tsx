import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useSubmit } from '../hooks/useSubmit'
import { Button, Card, Field, Notice } from '../components/ui/ui'

type Mode = 'signin' | 'signup' | 'forgot'

export default function LoginPage() {
  const { session, signIn, signUp, sendPasswordReset } = useAuth()
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)

  const submit = useSubmit(async () => {
    if (mode === 'signin') await signIn(email, password)
    else if (mode === 'forgot') await sendPasswordReset(email)
    else {
      const r = await signUp(email, password, name)
      if (r.needsConfirmation) setMode('signin')
    }
  })

  if (session) return <Navigate to="/" replace />

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    setLocalError(null)
    if (!/^\S+@\S+\.\S+$/.test(email)) return setLocalError('Enter a valid email address.')
    if (mode !== 'forgot' && password.length < 8) return setLocalError('Password must be at least 8 characters.')
    if (mode === 'signup' && name.trim().length < 2) return setLocalError('Enter your full name.')
    const msg = mode === 'forgot' ? 'Password reset email sent. Check your inbox.'
      : mode === 'signup' ? 'Account created. If asked, confirm your email, then sign in.' : null
    void submit.run(msg)
  }

  return (
    <div className="mx-auto grid min-h-screen max-w-md place-items-center p-4">
      <Card className="w-full space-y-4">
        <h1 className="text-xl font-semibold">{mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create student account' : 'Reset password'}</h1>
        <form onSubmit={onSubmit} className="space-y-3" noValidate>
          {mode === 'signup' && <Field id="name" label="Full name" value={name} onChange={e => setName(e.target.value)} autoComplete="name" />}
          <Field id="email" label="Email" type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" />
          {mode !== 'forgot' && <Field id="pw" label="Password (8+ characters)" type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} />}
          {(localError || submit.error) && <Notice kind="error">{localError || submit.error}</Notice>}
          {submit.success && <Notice kind="success">{submit.success}</Notice>}
          <Button type="submit" loading={submit.loading} className="w-full">
            {mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset email'}
          </Button>
        </form>
        <div className="flex flex-wrap gap-3 text-sm">
          {mode !== 'signin' && <button className="underline" onClick={() => { setMode('signin'); submit.reset() }}>Sign in</button>}
          {mode !== 'signup' && <button className="underline" onClick={() => { setMode('signup'); submit.reset() }}>New student? Create account</button>}
          {mode !== 'forgot' && <button className="underline" onClick={() => { setMode('forgot'); submit.reset() }}>Forgot password</button>}
        </div>
        <p className="text-xs text-navy-500">Teacher accounts are set up by the administrator. New sign-ups are always student accounts.</p>
      </Card>
    </div>
  )
}
