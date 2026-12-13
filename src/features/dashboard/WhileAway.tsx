import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { friendlyError } from '../../lib/errors'
import { useSubmit } from '../../hooks/useSubmit'
import { Button, Card, Notice } from '../../components/ui/ui'

// Teacher only: what the student did since the teacher last pressed "Mark as reviewed". Counts come straight from the database.
export default function WhileAway({ studentId }: { studentId: string }) {
  const [since, setSince] = useState<string | null>(null)
  const [c, setC] = useState<{ done: number; minutes: number; mistakes: number; doubts: number; unverified: number } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const rel = await supabase.from('teacher_student_relationships').select('last_reviewed_at').eq('student_id', studentId).maybeSingle()
    if (rel.error) { setError(friendlyError(rel.error)); return }
    const s = (rel.data?.last_reviewed_at as string | undefined) ?? '1970-01-01T00:00:00Z'
    const [done, sess, mis, doubts, unv] = await Promise.all([
      supabase.from('daily_progress').select('id', { count: 'exact', head: true }).eq('student_id', studentId).eq('status', 'completed').gt('updated_at', s),
      supabase.from('study_sessions').select('duration_minutes').eq('student_id', studentId).eq('source', 'student').gt('created_at', s),
      supabase.from('mistakes').select('id', { count: 'exact', head: true }).eq('student_id', studentId).eq('source', 'student').gt('created_at', s),
      supabase.from('doubts').select('id', { count: 'exact', head: true }).eq('student_id', studentId).eq('status', 'open'),
      supabase.from('test_results').select('id', { count: 'exact', head: true }).eq('student_id', studentId).eq('verification_status', 'unverified'),
    ])
    const failed = done.error ?? sess.error ?? mis.error ?? doubts.error ?? unv.error
    if (failed) { setError(friendlyError(failed)); return }
    setSince(rel.data?.last_reviewed_at ?? null)
    setC({
      done: done.count ?? 0, minutes: (sess.data ?? []).reduce((n, r) => n + (r.duration_minutes as number), 0),
      mistakes: mis.count ?? 0, doubts: doubts.count ?? 0, unverified: unv.count ?? 0,
    })
    setError(null)
  }, [studentId])
  useEffect(() => { void load() }, [load])

  const mark = useSubmit(async () => {
    const { error: e } = await supabase.from('teacher_student_relationships').update({ last_reviewed_at: new Date().toISOString() }).eq('student_id', studentId)
    if (e) throw e
    await load()
  })

  if (error) return <Notice kind="error">{error}</Notice>
  if (!c) return null
  const nothing = !c.done && !c.minutes && !c.mistakes && !c.doubts && !c.unverified
  return (
    <Card className="space-y-2">
      <h2 className="font-semibold">While you were away</h2>
      <p className="text-xs text-navy-500">{since ? `Since you last reviewed: ${new Date(since).toLocaleString('en-IN')}` : 'Since the beginning'}</p>
      {nothing ? <p className="text-sm">Nothing new to review.</p> : (
        <ul className="text-sm">
          <li>{c.done} task{c.done === 1 ? '' : 's'} completed</li>
          <li>{c.minutes} minutes of study logged by her</li>
          <li>{c.mistakes} mistake{c.mistakes === 1 ? '' : 's'} logged by her</li>
          <li>{c.doubts} doubt{c.doubts === 1 ? '' : 's'} waiting for an answer</li>
          <li>{c.unverified} unverified test result{c.unverified === 1 ? '' : 's'}</li>
        </ul>
      )}
      {mark.error && <Notice kind="error">{mark.error}</Notice>}
      <Button variant="ghost" loading={mark.loading} onClick={() => void mark.run(null)}>Mark as reviewed</Button>
    </Card>
  )
}
