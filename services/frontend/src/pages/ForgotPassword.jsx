import { useAccountAvailability } from '../hooks/useAccountAvailability'
import { useState } from 'react'
import { accountRequest } from '../utils/api'
import { Link } from 'react-router-dom'

function ForgotPassword() {
  const available = useAccountAvailability('recovery')
  const [email, setEmail] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!available) return
    if (loading) return
    setError('')
    setLoading(true)

    try {
      const data = await accountRequest('auth/forgot-password', { body: { email: email.trim() } })
      if (!data.message) throw new Error('Your request could not be confirmed. Please try again.')
      setSubmitted(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  if (submitted) {
    return (
      <section style={{ padding: '60px 0', background: 'var(--cream-bg)', minHeight: '70vh' }}>
        <div style={{ maxWidth: '450px', margin: '0 auto', padding: '0 20px' }}>
          <div style={{ background: 'var(--white)', padding: '40px', borderRadius: '10px', boxShadow: '0 4px 20px rgba(0,0,0,0.08)', textAlign: 'center' }}>
            <i className="fas fa-envelope-open-text" style={{ fontSize: '48px', color: 'var(--muted-gold)', marginBottom: '20px' }}></i>
            <h1 role="status" style={{ fontFamily: "'Playfair Display', serif", fontSize: '24px', marginBottom: '15px' }}>
              Check Your Email
            </h1>
            <p style={{ color: 'var(--dark-warmth)', marginBottom: '25px', lineHeight: '1.6' }}>
              If an account exists for <strong>{email.trim()}</strong>, check your inbox and spam folder for reset instructions.
            </p>
            <p><button type="button" className="btn-small" onClick={() => setSubmitted(false)}>Try another address</button></p>
            <Link to="/login" className="btn-shop" style={{ display: 'inline-block', padding: '12px 30px' }}>
              Back to Login
            </Link>
          </div>
        </div>
      </section>
    )
  }

  return (
    <section style={{ padding: '60px 0', background: 'var(--cream-bg)', minHeight: '70vh' }}>
      <div style={{ maxWidth: '450px', margin: '0 auto', padding: '0 20px' }}>
        <div style={{ background: 'var(--white)', padding: '40px', borderRadius: '10px', boxShadow: '0 4px 20px rgba(0,0,0,0.08)' }}>
          <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: '28px', textAlign: 'center', marginBottom: '10px' }}>
            Reset Password
          </h1>
          <p style={{ textAlign: 'center', color: 'var(--dark-warmth)', marginBottom: '30px', fontSize: '14px' }}>
            Enter your account email to request a password reset link.
          </p>

          {error && (
            <div role="alert" style={{ background: 'var(--error-bg)', color: 'var(--error)', padding: '12px', borderRadius: '5px', marginBottom: '20px', fontSize: '14px' }}>
              {error}
            </div>
          )}

          {!available && <p role="status" style={{ marginBottom: 16 }}>Password reset emails are temporarily unavailable. Please try again later. <Link to="/contact">Contact us</Link></p>}
          <form onSubmit={handleSubmit}>
            <div style={{ marginBottom: '25px' }}>
              <label htmlFor="reset-email" style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Email Address</label>
              <input
                id="reset-email" type="email" name="email" autoComplete="email" disabled={!available || loading}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="your@email.com"
                style={{ width: '100%', padding: '14px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }}
              />
            </div>

            <button
              type="submit"
              className="btn-shop"
              disabled={!available || loading}
              style={{ width: '100%', padding: '15px', opacity: loading ? 0.7 : 1 }}
            >
              {loading ? 'Sending...' : 'Send Reset Link'}
            </button>
          </form>

          <div style={{ marginTop: '25px', textAlign: 'center' }}>
            <Link to="/login" style={{ fontSize: '14px', color: 'var(--muted-gold)' }}>
              <i className="fas fa-arrow-left" style={{ marginRight: '6px' }}></i>
              Back to Login
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}

export default ForgotPassword
