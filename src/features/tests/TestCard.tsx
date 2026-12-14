import { useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { useSubmit } from '../../hooks/useSubmit'
import { formatDate, todayISO } from '../../lib/date'
import { TONE_TEXT, testStatus } from '../../lib/status'
import { BAND_TEXT, BAND_TONE, previousTest, verificationText } from '../../lib/bands'
import { Badge } from '../../components/ui/bits'
import { Button, Notice } from '../../components/ui/ui'
import type { TestRow } from '../../types/app'

export default function TestCard({ test, all, subjectName, chapterLabel, isTeacher, myUserCreated, passMark, onChanged }: {
  test: TestRow
  all: TestRow[]
  subjectName: string
  chapterLabel: string | null
  isTeacher: boolean
  myUserCreated: boolean // student created this test herself
  passMark: number
  onChanged: () => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [marks, setMarks] = useState(test.marks_obtained === null ? '' : String(test.marks_obtained))
  const [notes, setNotes] = useState(test.student_notes ?? '')
  const [comments, setComments] = useState(test.teacher_comments ?? '')
  const [weak, setWeak] = useState(test.main_weaknesses ?? '')
  const [localError, setLocalError] = useState<string | null>(null)

  const hasResult = test.result_id !== null
  const st = testStatus(test, todayISO(), passMark)
  const unverified = test.verification_status === 'unverified'
  const enteredByTeacher = test.verification_status === 'verified' && test.source === 'teacher'
  const prev = previousTest(test, all)
  const delta = prev && test.percentage !== null && prev.percentage !== null ? Math.round((test.percentage - prev.percentage) * 10) / 10 : null
  const canEditResult = isTeacher || !hasResult || unverified
  const canDelete = isTeacher || (test.source === 'student' && myUserCreated && (!hasResult || unverified))

  const saveResult = useSubmit(async () => {
    const m = Number(marks)
    const body = isTeacher
      ? { marks_obtained: m, teacher_comments: comments.trim() || null, main_weaknesses: weak.trim() || null }
      : { marks_obtained: m, student_notes: notes.trim() || null }
    const res = hasResult
      ? await supabase.from('test_results').update(body).eq('id', test.result_id!)
      : await supabase.from('test_results').insert({ ...body, test_id: test.id, student_id: test.student_id })
    if (res.error) throw res.error
    setEditing(false)
    await onChanged()
  })

  const verify = useSubmit(async () => {
    const { error } = await supabase.from('test_results').update({ verification_status: 'verified' }).eq('id', test.result_id!)
    if (error) throw error
    await onChanged()
  })

  const remove = useSubmit(async () => {
    const { error } = await supabase.from('tests').delete().eq('id', test.id)
    if (error) throw error
    await onChanged()
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const m = Number(marks)
    if (marks.trim() === '' || !(m >= 0) || m > test.total_marks) return setLocalError(`Enter marks between 0 and ${test.total_marks}.`)
    setLocalError(null)
    void saveResult.run(hasResult ? 'Marks saved.' : 'Marks recorded.')
  }

  const label = test.title || `Test ${test.test_number}`
  const input = 'w-full min-h-[44px] rounded-lg border border-sky-200 bg-white px-3'

  return (
    <li className="space-y-2 rounded-xl border border-sky-200 bg-white p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-medium">{label}</div>
          <div className="text-xs text-navy-500">
            {subjectName}{chapterLabel ? ` · ${chapterLabel}` : ' · whole subject'} · {formatDate(test.test_date)}
          </div>
        </div>
        {test.percentage !== null && <div className={`text-right text-2xl font-semibold ${TONE_TEXT[st.tone]}`}>{Math.round(test.percentage)}%</div>}
      </div>

      <div className="flex flex-wrap gap-1.5">
        <Badge tone={st.tone} icon={st.icon}>{st.label}</Badge>
        {test.is_diagnostic && <Badge tone="grey" icon="">Diagnostic (first test)</Badge>}
        {test.band && <Badge tone={BAND_TONE[test.band]} icon="">{BAND_TEXT[test.band]}</Badge>}
        {hasResult && <Badge tone={unverified ? 'purple' : 'grey'} icon="">{verificationText(test.verification_status, enteredByTeacher)}</Badge>}
        {test.retest_date && <Badge tone="blue">Retest: {formatDate(test.retest_date)}</Badge>}
      </div>

      {hasResult && <div className="text-sm">{test.marks_obtained} out of {test.total_marks} · pass mark {passMark}%{unverified ? ' · not yet checked by the teacher' : ''}</div>}
      {delta !== null && prev && (
        <div className={`text-sm ${delta > 0 ? 'text-good' : delta < 0 ? 'text-crit' : 'text-navy-500'}`}>
          {delta > 0 ? `Improved by ${delta} points` : delta < 0 ? `Down by ${Math.abs(delta)} points` : 'Same as the previous test'} (previous: {Math.round(prev.percentage ?? 0)}%)
          {(unverified || prev.verification_status === 'unverified') && ' · includes unverified marks'}
        </div>
      )}
      {test.is_diagnostic && hasResult && <p className="text-xs text-navy-500">This first test shows where she starts. It is a starting point, not a final grade.</p>}

      {test.main_weaknesses && <p className="text-sm"><strong>Main weaknesses:</strong> {test.main_weaknesses}</p>}
      {test.teacher_comments && <p className="text-sm"><strong>Teacher:</strong> {test.teacher_comments}</p>}
      {test.student_notes && !editing && <p className="text-sm text-navy-700"><strong>Notes:</strong> {test.student_notes}</p>}

      {editing && (
        <form onSubmit={onSubmit} className="space-y-2 rounded-lg bg-sky-50 p-3" noValidate>
          <label className="block text-sm"><span className="mb-1 block font-medium">Marks obtained (out of {test.total_marks})</span>
            <input className={input} inputMode="decimal" value={marks} onChange={e => setMarks(e.target.value)} /></label>
          {isTeacher ? (
            <>
              <label className="block text-sm"><span className="mb-1 block font-medium">Main weaknesses</span>
                <textarea className={`${input} py-2`} rows={2} maxLength={2000} value={weak} onChange={e => setWeak(e.target.value)} /></label>
              <label className="block text-sm"><span className="mb-1 block font-medium">Comments for the student</span>
                <textarea className={`${input} py-2`} rows={2} maxLength={2000} value={comments} onChange={e => setComments(e.target.value)} /></label>
              {hasResult && unverified && <p className="text-xs text-navy-500">Changing her marks saves them as "Corrected by teacher" and keeps what she entered.</p>}
            </>
          ) : (
            <label className="block text-sm"><span className="mb-1 block font-medium">Your notes</span>
              <textarea className={`${input} py-2`} rows={2} maxLength={2000} value={notes} onChange={e => setNotes(e.target.value)} /></label>
          )}
          {(localError || saveResult.error) && <Notice kind="error">{localError || saveResult.error}</Notice>}
          <div className="flex gap-2">
            <Button type="submit" loading={saveResult.loading}>Save</Button>
            <Button type="button" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </form>
      )}

      {!editing && (verify.error || remove.error) && <Notice kind="error">{verify.error || remove.error}</Notice>}
      {saveResult.success && !editing && <Notice kind="success">{saveResult.success}</Notice>}

      {!editing && (
        <div className="flex flex-wrap gap-2 pt-1">
          {isTeacher && hasResult && unverified && (
            <Button loading={verify.loading} onClick={() => void verify.run('Marks verified.')}>Verify marks</Button>
          )}
          {canEditResult && <Button variant="ghost" onClick={() => setEditing(true)}>{hasResult ? 'Edit marks' : 'Enter marks'}</Button>}
          {!canEditResult && <span className="text-xs text-navy-500">Verified marks are locked. Ask your teacher to correct them.</span>}
          {canDelete && (
            <Button variant="ghost" loading={remove.loading} onClick={() => {
              if (window.confirm(`Delete "${label}" and its marks?`)) void remove.run(null)
            }}>Delete</Button>
          )}
        </div>
      )}
    </li>
  )
}
