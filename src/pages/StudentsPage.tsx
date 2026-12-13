import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { useSubmit } from '../hooks/useSubmit'
import { useStudent } from '../context/StudentContext'
import { Button, Card, Field, Notice } from '../components/ui/ui'
import type { StudentRow } from '../types/app'
import StudentDataTools from '../features/students/StudentDataTools'

// Teacher: list own students, create one, show / regenerate the invite code.
export default function StudentsPage() {
  const { reload: reloadStudents } = useStudent()
  const [students, setStudents] = useState<StudentRow[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [approval, setApproval] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const [freshCode, setFreshCode] = useState<{ id: string; code: string } | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('students')
      .select('id, full_name, user_id, invite_code, invite_expires_at, self_study_mode, approval_required, created_at')
      .is('archived_at', null).order('created_at', { ascending: false })
    if (error) setLoadError(friendlyError(error)); else { setStudents(data as StudentRow[]); setLoadError(null) }
    setLoading(false)
  }, [])
  useEffect(() => { void load() }, [load])

  const create = useSubmit(async () => {
    const { data, error } = await supabase.rpc('create_student_profile', { p_full_name: name, p_approval_required: approval })
    if (error) throw error
    setFreshCode({ id: data.student_id, code: data.invite_code })
    setName(''); setApproval(false)
    await load()
    await reloadStudents()
  })

  const regen = useSubmit(async (id: string) => {
    const { data, error } = await supabase.rpc('regenerate_invite', { p_student: id })
    if (error) throw error
    setFreshCode({ id, code: data.invite_code })
    await load()
  })

  function onCreate(e: FormEvent) {
    e.preventDefault()
    if (name.trim().length < 2) return setLocalError('Enter the student’s full name.')
    setLocalError(null)
    void create.run('Student created. Give her the invite code below.')
  }

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <h2 className="text-lg font-semibold">Add a student</h2>
        <form onSubmit={onCreate} className="space-y-3" noValidate>
          <Field id="sname" label="Student full name" value={name} onChange={e => setName(e.target.value)} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={approval} onChange={e => setApproval(e.target.checked)} />
            I must approve chapter-completion changes
          </label>
          {(localError || create.error) && <Notice kind="error">{localError || create.error}</Notice>}
          {create.success && <Notice kind="success">{create.success}</Notice>}
          <Button type="submit" loading={create.loading}>Create student</Button>
        </form>
      </Card>

      {freshCode && (
        <Notice kind="info">
          Invite code: <strong className="select-all font-mono text-base">{freshCode.code}</strong> (valid 7 days, works once).
          Share it privately; it is not shown again after she joins.
        </Notice>
      )}
      {regen.error && <Notice kind="error">{regen.error}</Notice>}

      <Card>
        <h2 className="mb-2 text-lg font-semibold">Your students</h2>
        {loading && <p className="text-sm">Loading…</p>}
        {loadError && <Notice kind="error">{loadError}</Notice>}
        {!loading && !loadError && students.length === 0 && <p className="text-sm">No students yet.</p>}
        <ul className="divide-y divide-sky-100">
          {students.map(s => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div>
                <div className="font-medium">{s.full_name}</div>
                <div className="text-xs text-navy-500">
                  {s.user_id ? 'Account linked' : 'Waiting for her to join'}
                  {s.self_study_mode ? ' · Self-Study Mode on' : ''}
                </div>
              </div>
              {!s.user_id && <Button variant="ghost" loading={regen.loading} onClick={() => void regen.run(null, s.id)}>New invite code</Button>}
              <StudentDataTools studentId={s.id} fullName={s.full_name} onDeleted={async () => { await load(); await reloadStudents() }} />
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
