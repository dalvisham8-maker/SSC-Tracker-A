import { useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { useSubmit } from '../../hooks/useSubmit'
import { Button, Field, Notice } from '../../components/ui/ui'
import type { Chapter } from '../../types/app'

// Teacher only (the database also refuses anyone else). Add or edit one textbook chapter.
export default function ChapterForm({ subjectId, nextSort, initial, onDone, onCancel }: {
  subjectId: string
  nextSort: number
  initial?: Chapter
  onDone: () => Promise<void>
  onCancel: () => void
}) {
  const [no, setNo] = useState(initial?.chapter_no ?? '')
  const [name, setName] = useState(initial?.name ?? '')
  const [priority, setPriority] = useState(String(initial?.priority ?? 2))
  const [deadline, setDeadline] = useState(initial?.target_date ?? '')
  const [localError, setLocalError] = useState<string | null>(null)

  const save = useSubmit(async () => {
    const row = {
      chapter_no: no.trim(),
      name: name.trim(),
      priority: Number(priority),
      target_date: deadline || null,
    }
    const res = initial
      ? await supabase.from('chapters').update(row).eq('id', initial.id)
      : await supabase.from('chapters').insert({ ...row, subject_id: subjectId, sort_order: nextSort })
    if (res.error) throw res.error
    await onDone()
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (no.trim().length < 1 || no.trim().length > 20) return setLocalError('Enter the chapter number (for example 1 or 2.1).')
    if (name.trim().length < 1 || name.trim().length > 200) return setLocalError('Enter the exact chapter name from the textbook.')
    setLocalError(null)
    void save.run(null)
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-lg border border-sky-200 bg-sky-50 p-3" noValidate>
      <div className="grid grid-cols-3 gap-3">
        <Field id={`no-${initial?.id ?? subjectId}`} label="No." value={no} onChange={e => setNo(e.target.value)} />
        <div className="col-span-2">
          <Field id={`nm-${initial?.id ?? subjectId}`} label="Chapter name (as in textbook)" value={name} onChange={e => setName(e.target.value)} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Priority</span>
          <select value={priority} onChange={e => setPriority(e.target.value)}
            className="w-full min-h-[44px] rounded-lg border border-sky-200 bg-white px-3">
            <option value="1">Low</option>
            <option value="2">Medium</option>
            <option value="3">High</option>
          </select>
        </label>
        <Field id={`dl-${initial?.id ?? subjectId}`} label="Deadline (optional)" type="date" value={deadline} onChange={e => setDeadline(e.target.value)} />
      </div>
      {(localError || save.error) && <Notice kind="error">{localError || save.error}</Notice>}
      <div className="flex gap-2">
        <Button type="submit" loading={save.loading}>{initial ? 'Save chapter' : 'Add chapter'}</Button>
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  )
}
