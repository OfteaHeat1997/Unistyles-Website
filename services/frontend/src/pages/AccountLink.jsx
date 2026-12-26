import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

export default function AccountLink({ reset = false }) {
  const [params, setParams] = useSearchParams()
  const token = params.get('token')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const title = reset ? 'Set a new password' : 'Verify your email'
  const submit = async e => {
    e.preventDefault()
    if (!token || busy) return
    const values = new FormData(e.currentTarget)
    const password = values.get('password')
    if (reset && password !== values.get('confirmation')) return setError('Passwords do not match.')
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/auth/' + (reset ? 'reset-password' : 'verify-email'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reset ? { token, password } : { token })
      })
      const data = await response.json()
      if (!response.ok || !data.message) return setError(data.error || data.errors?.[0]?.msg || 'Check your link and try again.')
      setDone(true)
      setParams({}, { replace: true })
    } catch { setError('The service is temporarily unavailable. Please try again.') }
    finally { setBusy(false) }
  }
  return <section className="account-link">
    <h1>{title}</h1>
    {done ? <p role="status">{reset ? 'Password updated.' : 'Your email is verified.'} You can sign in now.</p>
      : !token ? <p role="alert">This link is incomplete. Open the full link from your email.</p>
      : <form onSubmit={submit}>
        {reset ? <>
          <label>New password<input type="password" autoComplete="new-password" name="password" required minLength={8}
            pattern="(?=.*[A-Z])(?=.*[0-9]).{8,}" aria-describedby="password-guide" /></label>
          <p id="password-guide">Use at least eight characters, a capital letter and a number.</p>
          <label>Confirm password<input type="password" autoComplete="new-password" name="confirmation" required /></label>
        </> : <p>Confirm this email address for your UniStyles account.</p>}
        {error && <p role="alert">{error}</p>}
        <button className="btn-shop" disabled={busy}>{busy ? 'Please wait…' : title}</button>
      </form>}
    {reset && !done && <Link to="/forgot-password">Request another link</Link>}
    <Link to="/login">Sign in</Link>
  </section>
}
