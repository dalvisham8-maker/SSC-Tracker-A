import { useCallback, useRef, useState } from 'react'
import { friendlyError } from '../lib/errors'

// Wraps a submit action: blocks double submissions, tracks loading, error and success.
export function useSubmit<A extends unknown[]>(action: (...args: A) => Promise<unknown>) {
  const inFlight = useRef(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const run = useCallback(async (successMessage: string | null, ...args: A) => {
    if (inFlight.current) return false
    inFlight.current = true
    setLoading(true); setError(null); setSuccess(null)
    try {
      await action(...args)
      if (successMessage) setSuccess(successMessage)
      return true
    } catch (e) {
      setError(friendlyError(e))
      return false
    } finally {
      inFlight.current = false
      setLoading(false)
    }
  }, [action])

  return { run, loading, error, success, reset: () => { setError(null); setSuccess(null) } }
}
