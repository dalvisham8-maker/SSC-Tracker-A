import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

// Number of unread notifications for the signed-in user. Refreshes on focus and every minute.
export function useUnreadCount() {
  const [count, setCount] = useState(0)
  const refresh = useCallback(async () => {
    const { count: n, error } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null)
    if (!error) setCount(n ?? 0)
  }, [])
  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => void refresh(), 60000)
    const onFocus = () => void refresh()
    window.addEventListener('focus', onFocus)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', onFocus) }
  }, [refresh])
  return { count, refresh }
}
