import { useAccountAvailability } from '../hooks/useAccountAvailability'
import { useStoreContact } from '../hooks/useStoreContact'
import { useState, useEffect } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { accountRequest } from '../utils/api'
import { accountReturnPath } from '../utils/session'
import { getAccountHelpUrl } from '../utils/whatsapp'

function Login() {
  const available = useAccountAvailability('signIn')
  const canRegister = useAccountAvailability('register')
  const canRecover = useAccountAvailability('recovery')
  const { chat } = useStoreContact()
  const navigate = useNavigate()
  const location = useLocation()
  const { user, login, isAuthenticated, loading: checking, error: authError, clearError,
    signingOut, canRetrySession, retrySession, logout } = useAuth()
  const [formData, setFormData] = useState({ email: '', password: '' })
  const [error, setError] = useState('')
  const [remember, setRemember] = useState(false)
  const [verify, setVerify] = useState(false)
  const [notice, setNotice] = useState(location.state?.notice || '')
  const [loading, setLoading] = useState(false)

  const [resending, setResending] = useState(false)
  const busy = loading || checking || signingOut || resending

  // Redirect if already authenticated
  useEffect(() => {
    if (isAuthenticated && !checking && !loading) {
      navigate(accountReturnPath(location.state?.from, user?.role), { replace: true })
    }
  }, [isAuthenticated, checking, loading, navigate, location.state, user?.role])

  const handleChange = (e) => {
    clearError()
    setFormData({ ...formData, [e.target.name]: e.target.value })
    setError('')
    setVerify(false)
    setNotice('')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!available) return
    if (busy) return
    setError('')
    setNotice('')
    setVerify(false)
    setLoading(true)

    try {
      const result = await login(formData.email, formData.password, remember)

      if (!result.success) {
        setError(result.error)
        setVerify(!!result.needsVerification)
      }
    } catch (err) {
      setError(err.message || 'Login failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <section style={{ padding: '60px 0', background: 'var(--cream-bg)', minHeight: '70vh' }}>
      <div style={{ maxWidth: '450px', margin: '0 auto', padding: '0 20px' }}>
        <div style={{ background: 'var(--white)', padding: '40px', borderRadius: '10px', boxShadow: '0 4px 20px rgba(0,0,0,0.08)' }}>
          <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: '28px', textAlign: 'center', marginBottom: '10px' }}>
            Welcome Back
          </h1>
          <p style={{ textAlign: 'center', color: 'var(--dark-warmth)', marginBottom: '30px' }}>
            Sign in to your account
          </p>

          {notice && <p role="status">{notice}</p>}
          {signingOut && <p role="status">Signing out…</p>}
          {checking && <p role="status">Checking your session…</p>}
          {authError && !error && !signingOut && <p role="alert">{authError}</p>}
          {canRetrySession && <div style={{ margin: '16px 0', display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <button type="button" className="btn-small" disabled={busy} onClick={retrySession}>Retry session</button>
            <button type="button" className="btn-small" disabled={busy} onClick={logout}>Sign out on this device</button>
          </div>}
          {error && (
            <div role="alert" style={{ background: verify ? '#FFF3E0' : 'var(--error-bg)', color: verify ? '#E65100' : 'var(--error)', padding: '12px', borderRadius: '5px', marginBottom: '20px', fontSize: '14px' }}>
              {error}
              {verify && !canRecover && (
                <p>Verification emails are temporarily unavailable. <Link to="/contact">Contact us for help</Link>.</p>
              )}
              {verify && canRecover && (
                <button type="button" disabled={busy} onClick={async () => {
                  if (busy) return
                  setResending(true)
                  try {
                    const data = await accountRequest('auth/resend-verification', { body: { email: formData.email.trim() } })
                    if (!data.message) throw new Error('Verification could not be requested. Try again.')
                    setError('')
                    setVerify(false)
                    setNotice('If your account still needs verification, check your inbox and spam folder for a new link.')
                  } catch (e) { setError(e.message) }
                  finally { setResending(false) }
                }} style={{ display: 'block', marginTop: '8px', background: 'none', border: 'none', color: '#E65100', textDecoration: 'underline', cursor: 'pointer', fontSize: '13px', padding: 0 }}>
                  {resending ? 'Requesting…' : 'Resend verification email'}
                </button>
              )}
            </div>
          )}

          {!available && <p role="status" style={{ marginBottom: 16 }}>Sign-in is temporarily unavailable. You can still browse the store and use the guest cart. <Link to="/contact">Contact us</Link></p>}
          <form onSubmit={handleSubmit}>
            <div style={{ marginBottom: '20px' }}>
              <label htmlFor="login-email" style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Email</label>
              <input
                id="login-email" type="email" disabled={!available || busy || canRetrySession}
                name="email" aria-label="Email" autoComplete="email"
                value={formData.email}
                onChange={handleChange}
                required
                style={{ width: '100%', padding: '14px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }}
                placeholder="your@email.com"
              />
            </div>

            <div style={{ marginBottom: '20px' }}>
              <label htmlFor="login-password" style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Password</label>
              <input
                id="login-password" type="password" disabled={!available || busy || canRetrySession}
                name="password" aria-label="Password" autoComplete="current-password"
                value={formData.password}
                onChange={handleChange}
                required
                style={{ width: '100%', padding: '14px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }}
                placeholder="Your password"
              />
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center', marginBottom: '25px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}>
                <input type="checkbox" disabled={!available || busy || canRetrySession} checked={remember} onChange={e => setRemember(e.target.checked)} />
                Remember me
              </label>
              {canRecover && <Link to="/forgot-password" style={{ fontSize: '13px', color: 'var(--muted-gold)' }}>Forgot password?</Link>}
            </div>

            <button
              type="submit"
              className="btn-shop"
              disabled={!available || busy || canRetrySession}
              style={{ width: '100%', padding: '15px', opacity: busy || canRetrySession ? 0.7 : 1 }}
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div style={{ marginTop: '25px', textAlign: 'center' }}>
            {canRegister && <p style={{ fontSize: '14px', color: 'var(--charcoal)' }}>
              Don't have an account?{' '}
              <Link to="/register" state={{ from: location.state?.from }} style={{ color: 'var(--muted-gold)', fontWeight: '500' }}>Create one</Link>
            </p>}
            {available && (!canRegister || !canRecover) && <p role="status" style={{ fontSize: '14px', lineHeight: 1.5 }}>
              {!canRegister && !canRecover ? 'New accounts and password resets are temporarily unavailable.'
                : !canRegister ? 'New accounts are temporarily unavailable.' : 'Password resets are temporarily unavailable.'}
              {' '}<Link to="/contact">Contact the store</Link> for help.
            </p>}
          </div>

          <div style={{ marginTop: '25px', paddingTop: '25px', borderTop: '1px solid var(--border-light)' }}>
            <a
              href={getAccountHelpUrl(chat)}
              className="btn-whatsapp"
              target="_blank"
              rel="noopener noreferrer"
              style={{ width: '100%', justifyContent: 'center', marginLeft: 0 }}
            >
              <i className="fab fa-whatsapp"></i>
              Need help? Contact us
            </a>
          </div>
        </div>
      </div>
    </section>
  )
}

export default Login
