import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { friendlyError } from '../lib/errors'
import { useSubmit } from '../hooks/useSubmit'
import { Badge } from '../components/ui/bits'
import { Button, Card, Notice } from '../components/ui/ui'

interface Notif {
  id: string; type: string; title: string; body: string | null; entity_table: string | null; read_at: string | null; created_at: string
}

// Where each kind of notification leads.
function target(n: Notif): string | null {
  switch (n.entity_table) {
    case 'chapters': case 'chapter_progress': return '/chapters'
    case 'tests': case 'test_results': return '/tests'
    case 'mistakes': return '/mistakes'
    case 'daily_tasks': return '/planner'
    case 'doubts': return '/doubts'
    case 'teacher_feedback': return '/feedback'
    case 'personal_goals': return '/journal'
    case 'self_study_periods': return '/'
    default: return null
  }
}

export default function NotificationsPage({ onRead }: { onRead?: () => void }) {
  const [items, setItems] = useState<Notif[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data, error: e } = await supabase.from('notifications')
      .select('id, type, title, body, entity_table, read_at, created_at').order('created_at', { ascending: false }).limit(100)
    if (e) setError(friendlyError(e)); else { setItems((data ?? []) as Notif[]); setError(null) }
    setLoading(false)
  }, [])
  useEffect(() => { void load() }, [load])

  const markOne = useSubmit(async (id: string) => {
    const { error: e } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id)
    if (e) throw e
    await load(); onRead?.()
  })
  const markAll = useSubmit(async () => {
    const { error: e } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null)
    if (e) throw e
    await load(); onRead?.()
  })

  if (loading) return <p className="p-4">Loading…</p>
  const unread = items.filter(i => !i.read_at).length
  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <h1 className="text-xl font-semibold">Notifications</h1>
        {unread > 0 && <Button variant="ghost" loading={markAll.loading} onClick={() => void markAll.run(null)}>Mark all read</Button>}
      </div>
      {(error || markOne.error || markAll.error) && <Notice kind="error">{error || markOne.error || markAll.error}</Notice>}
      {items.length === 0 ? <Card><p className="text-sm">Nothing yet. Reminders and updates will appear here.</p></Card> : (
        <ul className="space-y-2">
          {items.map(n => {
            const to = target(n)
            return (
              <li key={n.id} className={`rounded-xl border p-3 text-sm ${n.read_at ? 'border-sky-100 bg-white' : 'border-sky-300 bg-sky-100'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="font-medium">{n.title}</div>
                  {!n.read_at && <Badge tone="info">New</Badge>}
                </div>
                {n.body && <p className="text-navy-700">{n.body}</p>}
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-navy-500">
                  <span>{new Date(n.created_at).toLocaleString('en-IN')}</span>
                  {to && <Link to={to} className="underline" onClick={() => { if (!n.read_at) void markOne.run(null, n.id) }}>Open</Link>}
                  {!n.read_at && <button className="underline" onClick={() => void markOne.run(null, n.id)}>Mark read</button>}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
