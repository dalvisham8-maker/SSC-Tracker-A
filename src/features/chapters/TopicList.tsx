import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useSubmit } from '../../hooks/useSubmit'
import { Button, Notice } from '../../components/ui/ui'
import type { Topic } from '../../types/app'

// Topic checklist. Student and teacher can tick; only the teacher manages the topic list itself.
export default function TopicList({ chapterId, studentId, topics, doneIds, isTeacher, onChanged }: {
  chapterId: string; studentId: string; topics: Topic[]; doneIds: Set<string>; isTeacher: boolean; onChanged: () => Promise<void>
}) {
  const [bulk, setBulk] = useState('')
  const [managing, setManaging] = useState(false)

  const toggle = useSubmit(async (topic: Topic) => {
    const res = doneIds.has(topic.id)
      ? await supabase.from('topic_progress').delete().eq('student_id', studentId).eq('topic_id', topic.id)
      : await supabase.from('topic_progress').insert({ student_id: studentId, topic_id: topic.id })
    if (res.error) throw res.error
    await onChanged()
  })
  const add = useSubmit(async () => {
    const names = bulk.split('\n').map(x => x.trim()).filter(Boolean).slice(0, 40)
    if (names.length === 0) throw new Error('Type at least one topic name.')
    if (names.some(n => n.length > 200)) throw new Error('A topic name is longer than 200 characters.')
    const start = topics.reduce((m, t) => Math.max(m, t.sort_order), 0)
    const { error } = await supabase.from('chapter_topics').insert(names.map((name, i) => ({ chapter_id: chapterId, name, sort_order: start + (i + 1) * 10 })))
    if (error) throw error
    setBulk('')
    await onChanged()
  })
  const remove = useSubmit(async (topic: Topic) => {
    const { error } = await supabase.from('chapter_topics').delete().eq('id', topic.id)
    if (error) throw error
    await onChanged()
  })

  return (
    <div className="space-y-2">
      {topics.length === 0 && <p className="text-sm text-navy-500">{isTeacher ? 'No topics yet. Add the topics of this chapter below.' : 'Your teacher has not added topics for this chapter yet.'}</p>}
      <ul className="space-y-1">
        {topics.map(t => (
          <li key={t.id} className="flex items-center gap-2 rounded-lg bg-slate-50 px-2">
            <label className="flex min-h-[44px] flex-1 items-center gap-3 text-sm">
              <input type="checkbox" className="h-5 w-5" checked={doneIds.has(t.id)} disabled={toggle.loading} onChange={() => void toggle.run(null, t)} />
              <span className={doneIds.has(t.id) ? 'text-green-800' : ''}>{doneIds.has(t.id) ? '✓ ' : ''}{t.name}{doneIds.has(t.id) ? ' (done)' : ''}</span>
            </label>
            {isTeacher && managing && (
              <button className="px-2 text-sm underline" aria-label={`Delete topic ${t.name}`}
                onClick={() => { if (window.confirm(`Delete the topic "${t.name}"? Everyone's tick for it is removed.`)) void remove.run(null, t) }}>Delete</button>
            )}
          </li>
        ))}
      </ul>
      {(toggle.error || add.error || remove.error) && <Notice kind="error">{toggle.error || add.error || remove.error}</Notice>}
      {isTeacher && (
        <div className="space-y-2">
          <textarea className="w-full rounded-lg border border-sky-200 bg-white px-3 py-2 text-sm" rows={3} aria-label="New topics, one per line"
            placeholder={'Add topics, one per line\nExample:\nLatitudes\nLongitudes'} value={bulk} onChange={e => setBulk(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button loading={add.loading} disabled={!bulk.trim()} onClick={() => void add.run('Topics added.')}>Add topics</Button>
            {topics.length > 0 && <Button variant="ghost" onClick={() => setManaging(!managing)}>{managing ? 'Done editing' : 'Delete topics…'}</Button>}
          </div>
          {add.success && <Notice kind="success">{add.success}</Notice>}
        </div>
      )}
    </div>
  )
}
