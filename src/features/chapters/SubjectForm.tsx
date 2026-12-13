import { useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { useSubmit } from '../../hooks/useSubmit'
import { Button, Field, Notice } from '../../components/ui/ui'

// Teacher only: add an optional language or any other subject beyond the 9 standard ones.
export default function SubjectForm({ nextSort, onDone }: { nextSort: number; onDone: () => Promise<void> }) {
  const [name, setName] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)

  const save = useSubmit(async () => {
    const { error } = await supabase.from('subjects').insert({ name: name.trim(), category: 'optional_language', sort_order: nextSort })
    if (error) throw error
    setName('')
    await onDone()
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (name.trim().length < 2) return setLocalError('Enter the subject name, for example Sanskrit.')
    setLocalError(null)
    void save.run('Subject added.')
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3" noValidate>
      <Field id="new-subject" label="Optional language or extra subject" value={name} onChange={e => setName(e.target.value)} />
      {(localError || save.error) && <Notice kind="error">{localError || save.error}</Notice>}
      {save.success && <Notice kind="success">{save.success}</Notice>}
      <Button type="submit" loading={save.loading}>Add subject</Button>
    </form>
  )
}
