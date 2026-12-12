import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { useSubmit } from '../hooks/useSubmit'
import { Button, Card, Field, Notice } from '../components/ui/ui'

// Student links her login to the record her teacher created.
export default function JoinPage() {
  const { ctx, refreshContext } = useAuth()
  const nav = useNavigate()
  const [code, setCode] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)

  const submit = useSubmit(async () => {
    const { error } = await supabase.rpc('claim_student_invite', { p_code: code })
    if (error) throw error
    await refreshContext()
    nav('/', { replace: true })
  })

  if (ctx?.role !== 'student' || ctx.student_id) return <Navigate to="/" replace />

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (code.trim().length < 8) return setLocalError('Enter the invite code from your teacher.')
    setLocalError(null)
    void submit.run(null)
  }

  return (
    <div className="mx-auto grid min-h-screen max-w-md place-items-center p-4">
      <Card className="w-full space-y-4">
        <h1 className="text-xl font-semibold">Join your teacher</h1>
        <p className="text-sm">Enter the invite code your teacher gave you. It works once and expires after 7 days.</p>
        <form onSubmit={onSubmit} className="space-y-3" noValidate>
          <Field id="code" label="Invite code" value={code} onChange={e => setCode(e.target.value.toUpperCase())} autoCapitalize="characters" autoComplete="off" />
          {(localError || submit.error) && <Notice kind="error">{localError || submit.error}</Notice>}
          <Button type="submit" loading={submit.loading} className="w-full">Link my account</Button>
        </form>
      </Card>
    </div>
  )
}
