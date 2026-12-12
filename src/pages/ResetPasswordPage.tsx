import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useSubmit } from '../hooks/useSubmit'
import { Button, Card, Field, Notice } from '../components/ui/ui'

// Reached from the link in the reset email: Supabase signs the user in temporarily.
export default function ResetPasswordPage() {
  const { updatePassword, session } = useAuth()
  const [pw, setPw] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)
  const submit = useSubmit(async () => { await updatePassword(pw) })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (pw.length < 8) return setLocalError('Password must be at least 8 characters.')
    setLocalError(null)
    void submit.run('Password updated.')
  }

  return (
    <div className="mx-auto grid min-h-screen max-w-md place-items-center p-4">
      <Card className="w-full space-y-4">
        <h1 className="text-xl font-semibold">Choose a new password</h1>
        {!session && <Notice kind="info">Open this page from the link in your reset email.</Notice>}
        <form onSubmit={onSubmit} className="space-y-3" noValidate>
          <Field id="pw" label="New password" type="password" value={pw} onChange={e => setPw(e.target.value)} autoComplete="new-password" />
          {(localError || submit.error) && <Notice kind="error">{localError || submit.error}</Notice>}
          {submit.success && <Notice kind="success">{submit.success} <Link className="underline" to="/">Continue</Link></Notice>}
          <Button type="submit" loading={submit.loading} disabled={!session} className="w-full">Update password</Button>
        </form>
      </Card>
    </div>
  )
}
