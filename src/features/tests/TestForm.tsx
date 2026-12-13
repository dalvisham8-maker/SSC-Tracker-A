import { useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { useSubmit } from '../../hooks/useSubmit'
import { todayISO } from '../../lib/date'
import { Button, Field, Notice } from '../../components/ui/ui'
import type { Chapter, Subject } from '../../types/app'

const TYPES = [['chapter', 'Chapter test'], ['subject', 'Subject test'], ['mock', 'Mock / prelim'], ['retest', 'Retest'], ['practice', 'Practice paper'], ['other', 'Other']]

// Teacher: result is saved as Verified. Student: result is saved as "Student-entered / Unverified".
export default function TestForm({ studentId, subjects, chapters, isTeacher, onDone, onCancel }: {
  studentId: string
  subjects: Subject[]
  chapters: Chapter[]
  isTeacher: boolean
  onDone: () => Promise<void>
  onCancel: () => void
}) {
  const [subjectId, setSubjectId] = useState(subjects[0]?.id ?? '')
  const [chapterId, setChapterId] = useState('')
  const [type, setType] = useState('chapter')
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(todayISO())
  const [total, setTotal] = useState('')
  const [marks, setMarks] = useState('')
  const [notes, setNotes] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)

  const subjectChapters = chapters.filter(c => c.subject_id === subjectId)

  const save = useSubmit(async () => {
    const ins = await supabase.from('tests').insert({
      student_id: studentId, subject_id: subjectId, chapter_id: chapterId || null,
      test_type: type, title: title.trim() || null, test_date: date, total_marks: Number(total),
    }).select('id').single()
    if (ins.error) throw ins.error
    if (marks.trim() !== '') {
      const res = await supabase.from('test_results').insert({
        test_id: ins.data.id, student_id: studentId, marks_obtained: Number(marks),
        student_notes: notes.trim() || null,
      })
      if (res.error) {
        await supabase.from('tests').delete().eq('id', ins.data.id) // do not leave a half-saved test behind
        throw res.error
      }
    }
    await onDone()
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const t = Number(total), m = Number(marks)
    if (!subjectId) return setLocalError('Choose a subject.')
    if (!date) return setLocalError('Choose the test date.')
    if (!total.trim() || !(t > 0) || t > 1000) return setLocalError('Enter the total marks of the test (more than 0).')
    if (marks.trim() !== '' && (!(m >= 0) || m > t)) return setLocalError('Marks obtained must be between 0 and the total marks.')
    setLocalError(null)
    void save.run(null)
  }

  const sel = 'w-full min-h-[44px] rounded-lg border border-sky-200 bg-white px-3'
  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-xl border border-sky-200 bg-sky-50 p-3" noValidate>
      <h2 className="font-semibold">Add a test</h2>
      <label className="block text-sm"><span className="mb-1 block font-medium">Subject</span>
        <select className={sel} value={subjectId} onChange={e => { setSubjectId(e.target.value); setChapterId('') }}>
          {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select></label>
      <label className="block text-sm"><span className="mb-1 block font-medium">Chapter (leave empty for a whole-subject test)</span>
        <select className={sel} value={chapterId} onChange={e => setChapterId(e.target.value)}>
          <option value="">Whole subject</option>
          {subjectChapters.map(c => <option key={c.id} value={c.id}>{c.chapter_no}. {c.name}</option>)}
        </select></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm"><span className="mb-1 block font-medium">Type</span>
          <select className={sel} value={type} onChange={e => setType(e.target.value)}>
            {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select></label>
        <Field id="t-date" label="Test date" type="date" value={date} onChange={e => setDate(e.target.value)} />
      </div>
      <Field id="t-title" label="Title (optional)" value={title} maxLength={150} onChange={e => setTitle(e.target.value)} />
      <div className="grid grid-cols-2 gap-3">
        <Field id="t-total" label="Total marks" inputMode="decimal" value={total} onChange={e => setTotal(e.target.value)} />
        <Field id="t-marks" label="Marks obtained" inputMode="decimal" value={marks} onChange={e => setMarks(e.target.value)} />
      </div>
      <p className="text-xs text-navy-500">
        {isTeacher ? 'Marks you enter are saved as Verified.' : 'Marks you enter are saved as "Student-entered / Unverified" until your teacher verifies them.'}
        {' '}Leave marks empty if the test has not been marked yet.
      </p>
      {marks.trim() !== '' && (
        <label className="block text-sm"><span className="mb-1 block font-medium">Your notes about this test (optional)</span>
          <textarea className={`${sel} py-2`} rows={2} maxLength={2000} value={notes} onChange={e => setNotes(e.target.value)} /></label>
      )}
      {(localError || save.error) && <Notice kind="error">{localError || save.error}</Notice>}
      <div className="flex gap-2">
        <Button type="submit" loading={save.loading}>Save test</Button>
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  )
}
