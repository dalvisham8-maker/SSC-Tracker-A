// Turn database / network errors into messages a student or teacher can understand.
export function friendlyError(e: unknown): string {
  const msg = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e)
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return 'No internet connection. Please try again when you are online.'
  if (/Invalid login credentials/i.test(msg)) return 'Email or password is incorrect.'
  if (/User already registered/i.test(msg)) return 'An account with this email already exists. Try signing in.'
  if (/Email not confirmed/i.test(msg)) return 'Please confirm your email first (check your inbox), then sign in.'
  if (/Invalid or expired invite code/i.test(msg)) return 'This invite code is invalid or has expired. Ask your teacher for a new one.'
  if (/already linked/i.test(msg)) return 'This account is already linked to a student record.'
  if (/rate limit|too many/i.test(msg)) return 'Too many attempts. Please wait a minute and try again.'
  return msg
}
