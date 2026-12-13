import { useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { useSubmit } from '../../hooks/useSubmit'
import { todayISO } from '../../lib/date'
import { Button, Field, Notice } from '../../components/ui/ui'
import { MISTAKE_TYPES, type Chapter, type Subject, type TestRow } from '../../types/app'

// "Same error" = same subject + chapter + short label. Use the same label each time so repeats are detected.
export default function MistakeForm({ studentId, subjects, chapters, tests, isTeacher, onDone, onCancel }: {
  studentId: string
  subjects: Subject[]
  chapters: Chapter[]
  tests: TestRow[]
  isTeacher: boolean
  onDone: () => Promise<void>
  onCancel: () => void
}) {
  const [subjectId, setSubjectId] = useState(subjects[0]?.id ?? '')
  const [chapterId, setChapterId] = useState('')
  const [testId, setTestId] = useState('')
  const [type, setType] = useState<string>(MISTAKE_TYPES[0][0])
  const [code, setCode] = useState('')
  const [desc, setDesc] = useState('')
  const [method, setMethod] = useState('')
  const [explain, setExplain] = useState('')
  const [exercise, setExercise] = useState('')
  const [date, setDate] = useState(todayISO())
  const [localError, setLocalError] = useState<string | null>(null)

  const subjectChapters = chapters.filter(c => c.subject_id === subjectId)
  const subjectTests = tests.filter(t => t.subject_id === subjectId)

  const save = useSubmit(async () => {
    const row: Record<string, unknown> = {
      student_id: studentId, subject_id: subjectId, chapter_id: chapterId, test_id: testId || null,
      occurred_on: date, mistake_type: type, mistake_code: code.trim(), description: desc.trim(),
      correct_method: method.trim() || null,
    }
    if (isTeacher) {
      row.teacher_explanation = explain.trim() || null
      row.correction_exercise = exercise.trim() || null
    }
    const { error } = await supabase.from('mistakes').insert(row)
    if (error) throw error
    await onDone()
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!subjectId || !chapterId) return setLocalError('Choose the subject and the chapter.')
    if (code.trim().length < 2) return setLocalError('Give the mistake a short label (for example "sign error"). Use the same label each time it happens.')
    if (desc.trim().length < 1) return setLocalError('Describe what went wrong.')
    setLocalError(null)
    void save.run(null)
  }

  const sel = 'w-full min-h-[44px] rounded-lg border border-sky-200 bg-white px-3'
  const area = `${sel} py-2`
  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-xl border border-sky-200 bg-sky-50 p-3" noValidate>
      <h2 className="font-semibold">Log a mistake</h2>
      <label className="block text-sm"><span className="mb-1 block font-medium">Subject</span>
        <select className={sel} value={subjectId} onChange={e => { setSubjectId(e.target.value); setChapterId(''); setTestId('') }}>
          {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select></label>
      <label className="block text-sm"><span className="mb-1 block font-medium">Chapter</span>
        <select className={sel} value={chapterId} onChange={e => setChapterId(e.target.value)}>
          <option value="">Choose a chapter…</option>
          {subjectChapters.map(c => <option key={c.id} value={c.id}>{c.chapter_no}. {c.name}</option>)}
        </select></label>
      <label className="block text-sm"><span className="mb-1 block font-medium">From which test? (optional)</span>
        <select className={sel} value={testId} onChange={e => setTestId(e.target.value)}>
          <option value="">Not from a test</option>
          {subjectTests.map(t => <option key={t.id} value={t.id}>{t.title || `Test ${t.test_number}`} · {t.test_date}</option>)}
        </select></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm"><span className="mb-1 block font-medium">Type</span>
          <select className={sel} value={type} onChange={e => setType(e.target.value)}>
            {MISTAKE_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select></label>
        <Field id="m-date" label="Date" type="date" value={date} onChange={e => setDate(e.target.value)} />
      </div>
      <Field id="m-code" label="Short label (same label = same mistake)" value={code} maxLength={80} onChange={e => setCode(e.target.value)} />
      <label className="block text-sm"><span className="mb-1 block font-medium">What went wrong?</span>
        <textarea className={area} rows={3} maxLength={2000} value={desc} onChange={e => setDesc(e.target.value)} /></label>
      <label className="block text-sm"><span className="mb-1 block font-medium">Correct method (optional)</span>
        <textarea className={area} rows={2} maxLength={2000} value={method} onChange={e => setMethod(e.target.value)} /></label>
      {isTeacher && (
        <>
          <label className="block text-sm"><span className="mb-1 block font-medium">Teacher explanation (optional)</span>
            <textarea className={area} rows={2} maxLength={2000} value={explain} onChange={e => setExplain(e.target.value)} /></label>
          <label className="block text-sm"><span className="mb-1 block font-medium">Correction exercise (optional)</span>
            <textarea className={area} rows={2} maxLength={2000} value={exercise} onChange={e => setExercise(e.target.value)} /></label>
        </>
      )}
      <p className="text-xs text-navy-500">Making the same mistake several times inside one test counts once. Repeats in different tests (or on different days) raise the warning level.</p>
      {(localError || save.error) && <Notice kind="error">{localError || save.error}</Notice>}
      <div className="flex gap-2">
        <Button type="submit" loading={save.loading}>Save mistake</Button>
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  )
}
