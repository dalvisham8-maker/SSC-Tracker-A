import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { useStudent } from '../context/StudentContext'
import { Badge } from '../components/ui/bits'
import { Card, Notice } from '../components/ui/ui'
import { Select } from '../components/ui/inputs'

interface Entry {
  id: number; occurred_at: string; actor_role: string; table_name: string; action: 'INSERT' | 'UPDATE' | 'DELETE'
  changed_fields: string[] | null; old_data: Record<string, unknown> | null; new_data: Record<string, unknown> | null
}

const TABLES: Record<string, string> = {
  chapter_progress: 'Chapter progress', tests: 'Tests', test_results: 'Test marks', mistakes: 'Mistakes', daily_tasks: 'Tasks',
  daily_progress: 'Task progress', study_sessions: 'Study time', teacher_feedback: 'Teacher feedback', doubts: 'Doubts',
  daily_reflections: 'Reflections', personal_goals: 'Goals', student_notes: 'Notes', student_files: 'Files', chapters: 'Chapters',
  students: 'Student record',
}
const SKIP = new Set(['updated_at', 'version', 'created_at'])
const show = (v: unknown) => v === null || v === undefined ? '(empty)' : typeof v === 'string' ? (v.length > 60 ? v.slice(0, 60) + '…' : v) : String(v)

// Edit history. The database writes these rows itself; nobody can edit or delete them.
export default function HistoryPage() {
  const { student, studentId, isTeacher, loading: sLoading } = useStudent()
  const [rows, setRows] = useState<Entry[]>([])
  const [table, setTable] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!studentId) { setLoading(false); return }
    let q = supabase.from('audit_log').select('id, occurred_at, actor_role, table_name, action, changed_fields, old_data, new_data')
      .eq('student_id', studentId).order('occurred_at', { ascending: false }).limit(150)
    if (table) q = q.eq('table_name', table)
    const { data, error: e } = await q
    if (e) setError(friendlyError(e)); else { setRows((data ?? []) as Entry[]); setError(null) }
    setLoading(false)
  }, [studentId, table])
  useEffect(() => { setLoading(true); void load() }, [load])

  if (sLoading || loading) return <p className="p-4">Loading…</p>
  if (!student) return <Card><p>No student selected.</p>{isTeacher && <Link className="underline" to="/students">Go to Students</Link>}</Card>
  if (error) return <Notice kind="error">{error}</Notice>

  return (
    <div className="space-y-4">
      <div><h1 className="text-xl font-semibold">Edit history</h1><p className="text-sm text-navy-500">{student.full_name} · newest first, last 150 changes</p></div>
      <p className="rounded-lg bg-sky-100 p-3 text-xs text-navy-700">Every change to marks, progress, tasks and notes is recorded automatically with who made it. This list cannot be edited or deleted. Private teacher notes are never shown here.</p>
      <Select label="Show" value={table} onChange={setTable}>
        <option value="">Everything</option>
        {Object.entries(TABLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </Select>
      {rows.length === 0 ? <Card><p className="text-sm">No history yet.</p></Card> : (
        <ul className="space-y-2">
          {rows.map(r => {
            const fields = (r.changed_fields ?? []).filter(f => !SKIP.has(f))
            return (
              <li key={r.id} className="space-y-1 rounded-xl border border-sky-200 bg-white p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{TABLES[r.table_name] ?? r.table_name}</span>
                  <Badge tone={r.action === 'DELETE' ? 'crit' : r.action === 'INSERT' ? 'good' : 'info'}>{r.action === 'INSERT' ? 'Added' : r.action === 'UPDATE' ? 'Changed' : 'Deleted'}</Badge>
                </div>
                <div className="text-xs text-navy-500">{new Date(r.occurred_at).toLocaleString('en-IN')} · by {r.actor_role}</div>
                {r.action === 'UPDATE' && fields.map(f => (
                  <div key={f} className="text-xs"><strong>{f.replace(/_/g, ' ')}:</strong> {show(r.old_data?.[f])} → {show(r.new_data?.[f])}</div>
                ))}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
