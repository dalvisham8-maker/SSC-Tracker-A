import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useSubmit } from '../../hooks/useSubmit'
import { formatDate } from '../../lib/date'
import { SEVERITY_TEXT, SEVERITY_TONE } from '../../lib/bands'
import { Badge } from '../../components/ui/bits'
import { Button, Notice } from '../../components/ui/ui'
import { MISTAKE_TYPES, type MistakeRow, type Recurrence, type Resolution } from '../../types/app'

const typeLabel = (v: string) => MISTAKE_TYPES.find(([k]) => k === v)?.[1] ?? v
const STATUS: [Resolution, string][] = [['open', 'Open'], ['in_progress', 'Working on it'], ['resolved', 'Resolved']]

// Plain guidance by how often it has repeated. No guesses about why.
function suggestion(sev: Recurrence['severity'] | undefined, hasExercise: boolean): string | null {
  if (sev === 'high_priority') return 'This has happened in 4 or more different tests or days. Ask your teacher to go through it again, then do a correction exercise before the next test.'
  if (sev === 'red_repeated') return 'Third time. Re-learn the correct method, write it in your own words, and practise 5 similar questions.'
  if (sev === 'amber_warning') return hasExercise ? 'Second time. Do the correction exercise below before the next test.' : 'Second time. Read the correct method again and try two similar questions today.'
  return null
}

export default function MistakeCard({ mistake, rec, chapterLabel, subjectName, isTeacher, onChanged }: {
  mistake: MistakeRow
  rec: Recurrence | undefined
  chapterLabel: string
  subjectName: string
  isTeacher: boolean
  onChanged: () => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [explain, setExplain] = useState(mistake.teacher_explanation ?? '')
  const [exercise, setExercise] = useState(mistake.correction_exercise ?? '')
  const [note, setNote] = useState(mistake.student_note ?? '')

  const sev = rec?.severity ?? 'logged'
  const tip = mistake.resolution_status === 'resolved' ? null : suggestion(rec?.severity, Boolean(mistake.correction_exercise))
  const canDelete = isTeacher || (mistake.source === 'student' && !mistake.teacher_reviewed_at)

  const setStatus = useSubmit(async (status: Resolution) => {
    const { error } = await supabase.from('mistakes').update({ resolution_status: status }).eq('id', mistake.id)
    if (error) throw error
    await onChanged()
  })
  const saveDetails = useSubmit(async () => {
    const body = isTeacher
      ? { teacher_explanation: explain.trim() || null, correction_exercise: exercise.trim() || null }
      : { student_note: note.trim() || null }
    const { error } = await supabase.from('mistakes').update(body).eq('id', mistake.id)
    if (error) throw error
    setEditing(false)
    await onChanged()
  })
  const remove = useSubmit(async () => {
    const { error } = await supabase.from('mistakes').delete().eq('id', mistake.id)
    if (error) throw error
    await onChanged()
  })

  const area = 'w-full rounded-lg border border-sky-200 bg-white px-3 py-2'
  return (
    <li className="space-y-2 rounded-xl border border-sky-200 bg-white p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-medium">{mistake.mistake_code}</div>
          <div className="text-xs text-navy-500">{subjectName} · {chapterLabel} · {formatDate(mistake.occurred_on)}{mistake.test_number ? ` · Test ${mistake.test_number}` : ''}</div>
        </div>
        <Badge tone={SEVERITY_TONE[sev]}>{SEVERITY_TEXT[sev]}</Badge>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Badge tone="info">{typeLabel(mistake.mistake_type)}</Badge>
        {mistake.source === 'student' && <Badge tone="muted">Logged by student</Badge>}
        {rec && rec.occurrences > 1 && <Badge tone="muted">{rec.occurrences} times · first {formatDate(rec.first_seen)}</Badge>}
      </div>
      <p className="text-sm">{mistake.description}</p>
      {mistake.correct_method && <p className="text-sm"><strong>Correct method:</strong> {mistake.correct_method}</p>}
      {mistake.teacher_explanation && <p className="text-sm"><strong>Teacher explanation:</strong> {mistake.teacher_explanation}</p>}
      {mistake.correction_exercise && <p className="text-sm"><strong>Correction exercise:</strong> {mistake.correction_exercise}</p>}
      {mistake.student_note && !editing && <p className="text-sm text-navy-700"><strong>Note:</strong> {mistake.student_note}</p>}
      {tip && <p className="rounded-lg bg-amber-50 p-2 text-sm">{tip}</p>}

      {editing && (
        <div className="space-y-2 rounded-lg bg-sky-50 p-3">
          {isTeacher ? (
            <>
              <label className="block text-sm"><span className="mb-1 block font-medium">Teacher explanation</span>
                <textarea className={area} rows={2} maxLength={2000} value={explain} onChange={e => setExplain(e.target.value)} /></label>
              <label className="block text-sm"><span className="mb-1 block font-medium">Correction exercise</span>
                <textarea className={area} rows={2} maxLength={2000} value={exercise} onChange={e => setExercise(e.target.value)} /></label>
            </>
          ) : (
            <label className="block text-sm"><span className="mb-1 block font-medium">Your note</span>
              <textarea className={area} rows={2} maxLength={2000} value={note} onChange={e => setNote(e.target.value)} /></label>
          )}
          <div className="flex gap-2">
            <Button loading={saveDetails.loading} onClick={() => void saveDetails.run('Saved.')}>Save</Button>
            <Button variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </div>
      )}

      {(setStatus.error || saveDetails.error || remove.error) && <Notice kind="error">{setStatus.error || saveDetails.error || remove.error}</Notice>}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <label className="text-sm">
          <span className="sr-only">Status</span>
          <select value={mistake.resolution_status} disabled={setStatus.loading}
            onChange={e => void setStatus.run(null, e.target.value as Resolution)}
            className="min-h-[44px] rounded-lg border border-sky-200 bg-white px-3">
            {STATUS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        {!editing && <Button variant="ghost" onClick={() => setEditing(true)}>{isTeacher ? 'Explain / set exercise' : 'Add note'}</Button>}
        {canDelete && (
          <Button variant="ghost" loading={remove.loading} onClick={() => {
            if (window.confirm('Delete this mistake entry?')) void remove.run(null)
          }}>Delete</Button>
        )}
      </div>
    </li>
  )
}
