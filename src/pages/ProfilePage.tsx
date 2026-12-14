import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { useStudent } from '../context/StudentContext'
import { useSubmit } from '../hooks/useSubmit'
import { PASS_MARK } from '../lib/status'
import { Button, Card, Field, Notice } from '../components/ui/ui'
import ExamCountdown from '../features/dashboard/ExamCountdown'

export default function ProfilePage() {
  const { session, ctx, signOut, updatePassword, refreshContext } = useAuth()
  const { student, isTeacher, reload } = useStudent()
  const [name, setName] = useState(ctx?.full_name ?? '')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [passMark, setPassMark] = useState(String(student?.pass_percentage ?? PASS_MARK))
  const [localError, setLocalError] = useState<string | null>(null)

  const saveName = useSubmit(async () => {
    const v = name.trim()
    if (v.length < 1 || v.length > 100) throw new Error('Enter a name between 1 and 100 characters.')
    const { error } = await supabase.from('profiles').update({ full_name: v }).eq('id', ctx?.user_id ?? '')
    if (error) throw error
    await refreshContext()
    await reload()
  })
  const savePw = useSubmit(async () => {
    await updatePassword(pw)
    setPw(''); setPw2('')
  })
  const savePass = useSubmit(async () => {
    const n = Number(passMark)
    if (!student || !Number.isFinite(n) || n < 1 || n > 100) throw new Error('Pass mark must be between 1 and 100.')
    const { error } = await supabase.from('students').update({ pass_percentage: n }).eq('id', student.id)
    if (error) throw error
    await reload()
  })
  const saveApproval = useSubmit(async (value: boolean) => {
    if (!student) return
    const { error } = await supabase.from('students').update({ approval_required: value }).eq('id', student.id)
    if (error) throw error
    await reload()
  })

  function onPw(e: FormEvent) {
    e.preventDefault()
    if (pw.length < 8) return setLocalError('Use at least 8 characters.')
    if (pw !== pw2) return setLocalError('The two passwords do not match.')
    setLocalError(null)
    void savePw.run('Password changed.')
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Profile &amp; Settings</h1>

      <Card className="space-y-3">
        <h2 className="font-semibold">My account</h2>
        <div className="text-sm text-navy-700">Email: {session?.user.email ?? '—'}<br />Role: {ctx?.role ?? '—'}</div>
        <form className="space-y-2" onSubmit={e => { e.preventDefault(); void saveName.run('Name saved.') }}>
          <Field label="My name" id="pname" value={name} onChange={e => setName(e.target.value)} maxLength={100} />
          <Button type="submit" loading={saveName.loading}>Save name</Button>
          {saveName.error && <Notice kind="error">{saveName.error}</Notice>}
          {saveName.success && <Notice kind="success">{saveName.success}</Notice>}
        </form>
      </Card>

      <Card className="space-y-2">
        <h2 className="font-semibold">Change password</h2>
        <form className="space-y-2" onSubmit={onPw}>
          <Field label="New password" id="pw1" type="password" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} />
          <Field label="Type it again" id="pw2" type="password" autoComplete="new-password" value={pw2} onChange={e => setPw2(e.target.value)} />
          <Button type="submit" loading={savePw.loading}>Change password</Button>
          {(localError || savePw.error) && <Notice kind="error">{localError || savePw.error}</Notice>}
          {savePw.success && <Notice kind="success">{savePw.success}</Notice>}
        </form>
      </Card>

      {student && <ExamCountdown key={student.id + (student.exam_date ?? '')} student={student} isTeacher={isTeacher} reload={reload} />}

      {student && (
        <Card className="space-y-3">
          <h2 className="font-semibold">{isTeacher ? `Settings for ${student.full_name}` : 'My study settings'}</h2>
          {isTeacher ? (
            <>
              <form className="space-y-2" onSubmit={e => { e.preventDefault(); void savePass.run('Pass mark saved.') }}>
                <Field label="Pass mark (percent)" id="pm" type="number" inputMode="numeric" min={1} max={100} value={passMark} onChange={e => setPassMark(e.target.value)} />
                <Button type="submit" loading={savePass.loading}>Save pass mark</Button>
                {savePass.error && <Notice kind="error">{savePass.error}</Notice>}
                {savePass.success && <Notice kind="success">{savePass.success}</Notice>}
              </form>
              <label className="flex min-h-[44px] items-center gap-3 text-sm">
                <input type="checkbox" className="h-5 w-5" checked={student.approval_required} disabled={saveApproval.loading}
                  onChange={e => void saveApproval.run(null, e.target.checked)} />
                I must approve her chapter stage changes
              </label>
              {saveApproval.error && <Notice kind="error">{saveApproval.error}</Notice>}
            </>
          ) : (
            <ul className="space-y-1 text-sm">
              <li>Pass mark: <strong>{student.pass_percentage}%</strong> (set by your teacher)</li>
              <li>Chapter changes need teacher approval: <strong>{student.approval_required ? 'Yes' : 'No'}</strong></li>
            </ul>
          )}
        </Card>
      )}

      <Button variant="ghost" onClick={() => void signOut()}>Sign out</Button>
    </div>
  )
}
