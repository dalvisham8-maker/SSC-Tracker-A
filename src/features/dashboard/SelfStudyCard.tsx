import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useSubmit } from '../../hooks/useSubmit'
import { Badge } from '../../components/ui/bits'
import { Button, Card, Field, Notice } from '../../components/ui/ui'
import type { StudentSummary } from '../../context/StudentContext'

// Self-Study Mode: for days the teacher is not available. The database records each period and notifies the other side.
export default function SelfStudyCard({ student, isTeacher, reload }: { student: StudentSummary; isTeacher: boolean; reload: () => Promise<void> }) {
  const [note, setNote] = useState('')
  const on = student.self_study_mode
  const toggle = useSubmit(async () => {
    const { error } = await supabase.rpc('set_self_study_mode', { p_student: student.id, p_enabled: !on, p_note: !on && note.trim() ? note.trim() : null })
    if (error) throw error
    setNote('')
    await reload()
  })

  return (
    <Card className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">Self-Study Mode</h2>
        <Badge tone={on ? 'info' : 'muted'}>{on ? 'On' : 'Off'}</Badge>
      </div>
      <p className="text-sm text-navy-700">
        {on
          ? (isTeacher ? 'She is studying on her own. Everything she records is saved for your review.' : 'Teacher not available? Keep going: log your study, add doubts and write reflections. Your teacher will see everything when back.')
          : (isTeacher ? 'Turn this on when you will be unavailable.' : 'Turn this on when your teacher is not available. Your marks stay "Unverified" until your teacher checks them.')}
      </p>
      {!on && <Field id="ss-note" label="Note (optional)" value={note} maxLength={500} onChange={e => setNote(e.target.value)} />}
      {toggle.error && <Notice kind="error">{toggle.error}</Notice>}
      {toggle.success && <Notice kind="success">{toggle.success}</Notice>}
      <Button variant={on ? 'ghost' : 'primary'} loading={toggle.loading} onClick={() => void toggle.run(on ? 'Self-Study Mode is off.' : 'Self-Study Mode is on.')}>
        {on ? 'End Self-Study Mode' : 'Start Self-Study Mode'}
      </Button>
    </Card>
  )
}
