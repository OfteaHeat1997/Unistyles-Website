import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { accountRequest } from '../utils/api'
import { useAuth } from '../contexts/AuthContext'
import { useAccountAvailability } from '../hooks/useAccountAvailability'

export default function AccountLink({ reset = false }) {
  const [params, setParams] = useSearchParams()
  const token = params.get('token')?.trim()
  const { isAuthenticated, retrySession, logout, loading } = useAuth()
  const canSend = useAccountAvailability(reset ? 'recovery' : 'register')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const pending = useRef(null)
  const title = reset ? 'Set a new password' : 'Verify your email'

  useEffect(() => {
    if (token) setDone(false)
    setError('')
    setBusy(false)
    return () => { pending.current?.abort(); pending.current = null }
  }, [token])

  async function submit(event) {
    event.preventDefault()
    if (!token || busy || pending.current) return
    const values = new FormData(event.currentTarget)
    const password = values.get('password')
    if (reset && password !== values.get('confirmation')) return setError('Passwords do not match.')
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError('')
    try {
      const data = await accountRequest('auth/' + (reset ? 'reset-password' : 'verify-email'), {
        body: reset ? { token, password } : { token }, signal: controller.signal
      })
      if (controller.signal.aborted) return
      if (!data.message) throw new Error('The link could not be confirmed. Please try again.')
      setDone(true)
      setParams({}, { replace: true })
      // A link may belong to a different account. Recheck the signed-in user
      // rather than binding that account to the email in the link.
      if (reset && isAuthenticated) retrySession()
    } catch (err) {
      if (!controller.signal.aborted) setError(err.message)
    } finally {
      if (pending.current === controller) {
        pending.current = null
        setBusy(false)
      }
    }
  }

  return <section className="account-link">
    <h1>{title}</h1>
    {done ? <p role="status">{reset ? 'Password updated. Use your new password the next time you sign in.' : 'Your email is verified.'}</p>
      : !token ? <p role="alert">This link is incomplete. Open the full link from your email.</p>
      : <form onSubmit={submit} key={token}>
        {reset ? <>
          <label>New password<input type="password" autoComplete="new-password" name="password" required minLength={8}
            disabled={busy} pattern="(?=.*[A-Z])(?=.*[0-9]).{8,}" aria-describedby="password-guide" /></label>
          <p id="password-guide">Use at least eight characters, a capital letter and a number.</p>
          <label>Confirm password<input type="password" autoComplete="new-password" name="confirmation" required disabled={busy} /></label>
        </> : <p>Confirm this email address for your UniStyles account.</p>}
        {error && <p role="alert">{error}</p>}
        <button className="btn-shop" disabled={busy}>{busy ? 'Please wait…' : title}</button>
      </form>}
    {reset && !done && canSend && <Link to="/forgot-password">Request another link</Link>}
    {!done && !canSend && (error || !token) && <p role="status">New email links are temporarily unavailable. Try again later.</p>}
    {loading ? <p role="status">Checking your session…</p> : isAuthenticated ? <>
      <Link to="/profile">Go to your account</Link>
      <button type="button" className="btn-small" onClick={logout}>Sign out to use another account</button>
    </> : <Link to="/login">{!reset && error && canSend ? 'Sign in to request a new verification email' : 'Sign in'}</Link>}
  </section>
}
