import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { useStudent } from '../context/StudentContext'
import { useChapterData } from '../hooks/useChapterData'
import { useSubmit } from '../hooks/useSubmit'
import { formatDate, todayISO } from '../lib/date'
import { Badge } from '../components/ui/bits'
import { Button, Card, Field, Notice } from '../components/ui/ui'
import { Select, TextArea } from '../components/ui/inputs'

interface Reflection { id: string; reflection_date: string; went_well: string | null; difficulties: string | null; tomorrow_plan: string | null }
interface Goal { id: string; title: string; description: string | null; target_date: string | null; status: 'active' | 'achieved' | 'dropped' }
interface Note { id: string; subject_id: string | null; chapter_id: string | null; title: string; body: string | null; created_at: string }
interface FileRow { id: string; note_id: string | null; storage_path: string; file_name: string; mime_type: string; size_bytes: number }

const MIME_OK = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/plain']
const MAX_BYTES = 10 * 1024 * 1024
type Tab = 'reflections' | 'goals' | 'notes'

export default function JournalPage() {
  const { student, studentId, isTeacher, loading: sLoading } = useStudent()
  const cd = useChapterData(studentId)
  const [tab, setTab] = useState<Tab>('reflections')
  const [refl, setRefl] = useState<Reflection[]>([])
  const [goals, setGoals] = useState<Goal[]>([])
  const [notes, setNotes] = useState<Note[]>([])
  const [files, setFiles] = useState<FileRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // forms
  const [rDate, setRDate] = useState(todayISO())
  const [rWell, setRWell] = useState(''); const [rHard, setRHard] = useState(''); const [rPlan, setRPlan] = useState('')
  const [gTitle, setGTitle] = useState(''); const [gDesc, setGDesc] = useState(''); const [gDate, setGDate] = useState('')
  const [nTitle, setNTitle] = useState(''); const [nBody, setNBody] = useState(''); const [nSubject, setNSubject] = useState(''); const [nChapter, setNChapter] = useState('')

  const reload = useCallback(async () => {
    if (!studentId) { setLoading(false); return }
    const [r, g, n, f] = await Promise.all([
      supabase.from('daily_reflections').select('id, reflection_date, went_well, difficulties, tomorrow_plan').eq('student_id', studentId).order('reflection_date', { ascending: false }).limit(30),
      supabase.from('personal_goals').select('id, title, description, target_date, status').eq('student_id', studentId).order('created_at', { ascending: false }),
      supabase.from('student_notes').select('id, subject_id, chapter_id, title, body, created_at').eq('student_id', studentId).order('created_at', { ascending: false }),
      supabase.from('student_files').select('id, note_id, storage_path, file_name, mime_type, size_bytes').eq('student_id', studentId),
    ])
    const failed = r.error ?? g.error ?? n.error ?? f.error
    if (failed) setError(friendlyError(failed))
    else {
      setRefl((r.data ?? []) as Reflection[]); setGoals((g.data ?? []) as Goal[]); setNotes((n.data ?? []) as Note[]); setFiles((f.data ?? []) as FileRow[]); setError(null)
    }
    setLoading(false)
  }, [studentId])
  useEffect(() => { setLoading(true); void reload() }, [reload])

  // Opening a date loads what was already written for it.
  useEffect(() => {
    const ex = refl.find(x => x.reflection_date === rDate)
    setRWell(ex?.went_well ?? ''); setRHard(ex?.difficulties ?? ''); setRPlan(ex?.tomorrow_plan ?? '')
  }, [rDate, refl])

  const saveRefl = useSubmit(async () => {
    const { error: e } = await supabase.from('daily_reflections').upsert({
      student_id: studentId, reflection_date: rDate, went_well: rWell.trim() || null, difficulties: rHard.trim() || null, tomorrow_plan: rPlan.trim() || null,
    }, { onConflict: 'student_id,reflection_date' })
    if (e) throw e
    await reload()
  })
  const addGoal = useSubmit(async () => {
    const { error: e } = await supabase.from('personal_goals').insert({ student_id: studentId, title: gTitle.trim(), description: gDesc.trim() || null, target_date: gDate || null })
    if (e) throw e
    setGTitle(''); setGDesc(''); setGDate(''); await reload()
  })
  const setGoal = useSubmit(async (id: string, status: Goal['status']) => {
    const { error: e } = await supabase.from('personal_goals').update({ status }).eq('id', id)
    if (e) throw e
    await reload()
  })
  const delGoal = useSubmit(async (id: string) => {
    const { error: e } = await supabase.from('personal_goals').delete().eq('id', id)
    if (e) throw e
    await reload()
  })
  const addNote = useSubmit(async () => {
    const { error: e } = await supabase.from('student_notes').insert({
      student_id: studentId, title: nTitle.trim(), body: nBody.trim() || null, subject_id: nSubject || null, chapter_id: nChapter || null,
    })
    if (e) throw e
    setNTitle(''); setNBody(''); setNSubject(''); setNChapter(''); await reload()
  })
  const delNote = useSubmit(async (note: Note) => {
    const paths = files.filter(f => f.note_id === note.id).map(f => f.storage_path)
    if (paths.length) await supabase.storage.from('study-files').remove(paths)
    const { error: e } = await supabase.from('student_notes').delete().eq('id', note.id)
    if (e) throw e
    await reload()
  })
  const upload = useSubmit(async (noteId: string, file: File) => {
    if (!MIME_OK.includes(file.type)) throw new Error('Only PDF, PNG, JPG, WEBP or text files can be added.')
    if (file.size > MAX_BYTES) throw new Error('That file is larger than 10 MB.')
    const safe = file.name.replace(/[^A-Za-z0-9._-]/g, '_').slice(-100)
    const path = `${studentId}/${crypto.randomUUID()}-${safe}`
    const up = await supabase.storage.from('study-files').upload(path, file, { contentType: file.type })
    if (up.error) throw up.error
    const { error: e } = await supabase.from('student_files').insert({
      student_id: studentId, note_id: noteId, storage_path: path, file_name: file.name.slice(0, 200), mime_type: file.type, size_bytes: file.size,
    })
    if (e) { await supabase.storage.from('study-files').remove([path]); throw e }
    await reload()
  })
  const delFile = useSubmit(async (f: FileRow) => {
    const rm = await supabase.storage.from('study-files').remove([f.storage_path])
    if (rm.error) throw rm.error
    const { error: e } = await supabase.from('student_files').delete().eq('id', f.id)
    if (e) throw e
    await reload()
  })
  const open = useSubmit(async (f: FileRow) => {
    const { data, error: e } = await supabase.storage.from('study-files').createSignedUrl(f.storage_path, 300)
    if (e || !data) throw e ?? new Error('Could not open the file.')
    window.open(data.signedUrl, '_blank', 'noopener')
  })

  if (sLoading || cd.loading || loading) return <p className="p-4">Loading…</p>
  if (!student) return <Card><p>{isTeacher ? 'Add a student first.' : 'Your account is not linked to a student record yet.'}</p>
    {isTeacher && <Link className="mt-2 inline-block underline" to="/students">Go to Students</Link>}</Card>
  if (error || cd.error) return <Notice kind="error">{error || cd.error}</Notice>

  const subjectName = (id: string | null) => cd.subjects.find(s => s.id === id)?.name
  const chapterName = (id: string | null) => { const c = cd.chapters.find(x => x.id === id); return c ? `${c.chapter_no}. ${c.name}` : undefined }
  const anyError = saveRefl.error || addGoal.error || setGoal.error || delGoal.error || addNote.error || delNote.error || upload.error || delFile.error || open.error
  const tabBtn = (t: Tab, label: string) => (
    <button key={t} onClick={() => setTab(t)} aria-pressed={tab === t}
      className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium ${tab === t ? 'bg-navy-900 text-white' : 'border border-sky-200 bg-white'}`}>{label}</button>
  )

  return (
    <div className="space-y-4">
      <div><h1 className="text-xl font-semibold">Journal</h1><p className="text-sm text-navy-500">{student.full_name}</p></div>
      {isTeacher && <Notice kind="info">This is the student's own writing. You can read it but not edit it.</Notice>}
      <div className="flex gap-2">{tabBtn('reflections', 'Reflections')}{tabBtn('goals', 'Goals')}{tabBtn('notes', 'Notes')}</div>
      {anyError && <Notice kind="error">{anyError}</Notice>}

      {tab === 'reflections' && (
        <div className="space-y-3">
          {!isTeacher && (
            <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50 p-3">
              <Field id="rf-date" label="Day" type="date" max={todayISO()} value={rDate} onChange={e => setRDate(e.target.value)} />
              <TextArea label="What went well?" rows={2} max={3000} value={rWell} onChange={setRWell} />
              <TextArea label="What was difficult?" rows={2} max={3000} value={rHard} onChange={setRHard} />
              <TextArea label="Plan for tomorrow" rows={2} max={3000} value={rPlan} onChange={setRPlan} />
              {saveRefl.success && <Notice kind="success">{saveRefl.success}</Notice>}
              <Button loading={saveRefl.loading} disabled={!rDate || !(rWell.trim() || rHard.trim() || rPlan.trim())} onClick={() => void saveRefl.run('Reflection saved.')}>Save reflection</Button>
            </div>
          )}
          {refl.length === 0 && <Card><p className="text-sm">No reflections yet.</p></Card>}
          <ul className="space-y-2">
            {refl.map(r => (
              <li key={r.id} className="space-y-1 rounded-xl border border-sky-200 bg-white p-3 text-sm">
                <div className="font-medium">{formatDate(r.reflection_date)}</div>
                {r.went_well && <p><strong>Went well:</strong> {r.went_well}</p>}
                {r.difficulties && <p><strong>Difficult:</strong> {r.difficulties}</p>}
                {r.tomorrow_plan && <p><strong>Tomorrow:</strong> {r.tomorrow_plan}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {tab === 'goals' && (
        <div className="space-y-3">
          {!isTeacher && (
            <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50 p-3">
              <Field id="g-title" label="Goal" value={gTitle} maxLength={200} onChange={e => setGTitle(e.target.value)} />
              <TextArea label="Details (optional)" rows={2} value={gDesc} onChange={setGDesc} />
              <Field id="g-date" label="Target date (optional)" type="date" value={gDate} onChange={e => setGDate(e.target.value)} />
              <Button loading={addGoal.loading} disabled={!gTitle.trim()} onClick={() => void addGoal.run('Goal added.')}>Add goal</Button>
            </div>
          )}
          {goals.length === 0 && <Card><p className="text-sm">No goals yet.</p></Card>}
          <ul className="space-y-2">
            {goals.map(g => (
              <li key={g.id} className="space-y-1 rounded-xl border border-sky-200 bg-white p-3 text-sm">
                <div className="flex items-center justify-between gap-2"><span className="font-medium">{g.title}</span>
                  <Badge tone={g.status === 'achieved' ? 'good' : g.status === 'dropped' ? 'muted' : 'info'}>{g.status === 'active' ? 'In progress' : g.status === 'achieved' ? 'Achieved' : 'Dropped'}</Badge></div>
                {g.description && <p>{g.description}</p>}
                {g.target_date && <p className="text-xs text-navy-500">Target: {formatDate(g.target_date)}</p>}
                {!isTeacher && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {g.status !== 'achieved' && <Button variant="ghost" onClick={() => void setGoal.run(null, g.id, 'achieved')}>Achieved</Button>}
                    {g.status !== 'dropped' && <Button variant="ghost" onClick={() => void setGoal.run(null, g.id, 'dropped')}>Drop</Button>}
                    {g.status !== 'active' && <Button variant="ghost" onClick={() => void setGoal.run(null, g.id, 'active')}>Reopen</Button>}
                    <Button variant="ghost" onClick={() => { if (window.confirm('Delete this goal?')) void delGoal.run(null, g.id) }}>Delete</Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {tab === 'notes' && (
        <div className="space-y-3">
          {!isTeacher && (
            <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50 p-3">
              <Field id="n-title" label="Title" value={nTitle} maxLength={150} onChange={e => setNTitle(e.target.value)} />
              <Select label="Subject (optional)" value={nSubject} onChange={v => { setNSubject(v); setNChapter('') }}>
                <option value="">Not specific</option>{cd.subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
              {nSubject && <Select label="Chapter (optional)" value={nChapter} onChange={setNChapter}>
                <option value="">Not specific</option>{cd.chapters.filter(c => c.subject_id === nSubject).map(c => <option key={c.id} value={c.id}>{c.chapter_no}. {c.name}</option>)}
              </Select>}
              <TextArea label="Note" rows={4} max={20000} value={nBody} onChange={setNBody} />
              <Button loading={addNote.loading} disabled={!nTitle.trim()} onClick={() => void addNote.run('Note saved. You can attach files to it below.')}>Save note</Button>
            </div>
          )}
          {notes.length === 0 && <Card><p className="text-sm">No notes yet.</p></Card>}
          <ul className="space-y-3">
            {notes.map(n => (
              <li key={n.id} className="space-y-2 rounded-xl border border-sky-200 bg-white p-3 text-sm">
                <div className="font-medium">{n.title}</div>
                <div className="text-xs text-navy-500">{[subjectName(n.subject_id), chapterName(n.chapter_id)].filter(Boolean).join(' · ') || 'General'} · {formatDate(n.created_at.slice(0, 10))}</div>
                {n.body && <p className="whitespace-pre-wrap">{n.body}</p>}
                <ul className="space-y-1">
                  {files.filter(f => f.note_id === n.id).map(f => (
                    <li key={f.id} className="flex items-center justify-between gap-2 rounded-lg bg-sky-50 px-3 py-2">
                      <button className="min-w-0 truncate text-left underline" onClick={() => void open.run(null, f)}>{f.file_name}</button>
                      <span className="shrink-0 text-xs text-navy-500">{Math.max(1, Math.round(f.size_bytes / 1024))} KB</span>
                      {!isTeacher && <button className="shrink-0 text-xs underline" onClick={() => { if (window.confirm('Remove this file?')) void delFile.run(null, f) }}>Remove</button>}
                    </li>
                  ))}
                </ul>
                {!isTeacher && (
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="cursor-pointer rounded-lg border border-sky-200 bg-white px-3 py-2 text-sm">
                      {upload.loading ? 'Uploading…' : 'Attach file'}
                      <input type="file" className="sr-only" accept=".pdf,.png,.jpg,.jpeg,.webp,.txt" disabled={upload.loading}
                        onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void upload.run('File attached.', n.id, file) }} />
                    </label>
                    <Button variant="ghost" onClick={() => { if (window.confirm(`Delete "${n.title}" and its files?`)) void delNote.run(null, n) }}>Delete note</Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
