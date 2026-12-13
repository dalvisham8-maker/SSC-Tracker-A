import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useSubmit } from '../../hooks/useSubmit'
import { Button, Field, Notice } from '../../components/ui/ui'

// Teacher only (the database refuses anyone else). Export everything stored about a student, or delete it all.
export default function StudentDataTools({ studentId, fullName, onDeleted }: { studentId: string; fullName: string; onDeleted: () => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState('')

  const exportData = useSubmit(async () => {
    const { data, error } = await supabase.rpc('export_student_data', { p_student: studentId })
    if (error) throw error
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${fullName.replace(/[^A-Za-z0-9]+/g, '-')}-data-${new Date().toISOString().slice(0, 10)}.json`
    document.body.appendChild(a); a.click(); a.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 2000)
  })

  const del = useSubmit(async () => {
    // 1. remove stored files first (the database refuses to delete while files remain)
    const paths = await supabase.rpc('list_student_file_paths', { p_student: studentId })
    if (paths.error) throw paths.error
    const list = ((paths.data ?? []) as unknown[]).map(p => (typeof p === 'string' ? p : String((p as Record<string, unknown>).list_student_file_paths ?? Object.values(p as object)[0])))
    if (list.length) {
      const rm = await supabase.storage.from('study-files').remove(list)
      if (rm.error) throw rm.error
      const rows = await supabase.from('student_files').delete().eq('student_id', studentId)
      if (rows.error) throw rows.error
    }
    // 2. delete everything about the student; the exact name must be typed
    const res = await supabase.rpc('delete_student_data', { p_student: studentId, p_confirm_name: confirm.trim() })
    if (res.error) throw res.error
    setOpen(false); setConfirm('')
    await onDeleted()
  })

  return (
    <div className="w-full space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" loading={exportData.loading} onClick={() => void exportData.run('Downloaded.')}>Export data</Button>
        <Button variant="ghost" onClick={() => setOpen(!open)}>Delete all data…</Button>
      </div>
      {exportData.error && <Notice kind="error">{exportData.error}</Notice>}
      {exportData.success && <Notice kind="success">Data file downloaded.</Notice>}
      {open && (
        <div className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm">
          <p><strong>This permanently deletes</strong> every record, file and the login of {fullName}. It cannot be undone. Export her data first if you may need it.</p>
          <Field id={`del-${studentId}`} label={`Type "${fullName}" to confirm`} value={confirm} onChange={e => setConfirm(e.target.value)} />
          {del.error && <Notice kind="error">{del.error}</Notice>}
          <div className="flex gap-2">
            <Button loading={del.loading} disabled={confirm.trim() !== fullName} onClick={() => void del.run(null)}>Delete permanently</Button>
            <Button variant="ghost" onClick={() => { setOpen(false); setConfirm('') }}>Cancel</Button>
          </div>
        </div>
      )}
    </div>
  )
}
