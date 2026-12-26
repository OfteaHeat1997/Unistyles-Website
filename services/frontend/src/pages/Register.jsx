import { useAccountAvailability } from '../hooks/useAccountAvailability'
import { useState, useEffect } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { accountReturnPath } from '../utils/session'
import { useAuth } from '../contexts/AuthContext'

function Register() {
  const available = useAccountAvailability('register')
  const navigate = useNavigate()
  const location = useLocation()
  const { user, register, isAuthenticated, loading: checking, clearError } = useAuth()
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: ''
  })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  // Redirect if already authenticated
  useEffect(() => {
    if (isAuthenticated) {
      const from = accountReturnPath(location.state?.from, user?.role)
      navigate(from, { replace: true })
    }
  }, [isAuthenticated, navigate, location, user?.role])

  // Clear auth errors on mount
  useEffect(() => {
    clearError()
  }, [clearError])

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value })
    setError('') // Clear error on input change
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!available) return
    setError('')

    if (loading || checking) return
    if (!formData.firstName.trim() || !formData.lastName.trim()) {
      setError('Enter your first and last name.')
      return
    }
    if (formData.password !== formData.confirmPassword) {
      setError('Passwords do not match')
      return
    }

    if (formData.password.length < 8 || !/[A-Z]/.test(formData.password) || !/[0-9]/.test(formData.password)) {
      setError('Use at least 8 characters, a capital letter and a number')
      return
    }

    setLoading(true)

    try {
      const result = await register({
        firstName: formData.firstName.trim(),
        lastName: formData.lastName.trim(),
        email: formData.email.trim(),
        phone: formData.phone.trim(),
        password: formData.password
      })

      if (!result.success) {
        setError(result.error)
      } else {
        navigate('/login', { replace: true, state: { from: location.state?.from,
          notice: result.needsVerification
            ? 'Account created. Check your inbox and spam folder for the verification link. If it does not arrive, sign in to request another.'
            : 'Account created. You can now sign in.' } })
      }
    } catch (err) {
      setError(err.message || 'Registration failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <section style={{ padding: '60px 0', background: 'var(--cream-bg)', minHeight: '70vh' }}>
      <div style={{ maxWidth: '500px', margin: '0 auto', padding: '0 20px' }}>
        <div style={{ background: 'var(--white)', padding: '40px', borderRadius: '10px', boxShadow: '0 4px 20px rgba(0,0,0,0.08)' }}>
          <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: '28px', textAlign: 'center', marginBottom: '10px' }}>
            Create Account
          </h1>
          <p style={{ textAlign: 'center', color: 'var(--dark-warmth)', marginBottom: '30px' }}>
            Create your UniStyles account to see your orders.
          </p>

          {error && (
            <div role="alert" style={{ background: 'var(--error-bg)', color: 'var(--error)', padding: '12px', borderRadius: '5px', marginBottom: '20px', fontSize: '14px' }}>
              {error}
            </div>
          )}

          {!available && <p role="status" style={{ marginBottom: 16 }}>Registration is temporarily unavailable. Please try again later. <Link to="/contact">Contact us</Link></p>}
          <form onSubmit={handleSubmit}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(150px, 100%), 1fr))', gap: '15px', marginBottom: '20px' }}>
              <div>
                <label htmlFor="register-firstName" style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>First Name *</label>
                <input
                  type="text"
                  id="register-firstName" name="firstName" autoComplete="given-name" disabled={!available || loading || checking}
                  value={formData.firstName}
                  onChange={handleChange}
                  required
                  style={{ width: '100%', padding: '14px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }}
                />
              </div>
              <div>
                <label htmlFor="register-lastName" style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Last Name *</label>
                <input
                  type="text"
                  id="register-lastName" name="lastName" autoComplete="family-name" disabled={!available || loading || checking}
                  value={formData.lastName}
                  onChange={handleChange}
                  required
                  style={{ width: '100%', padding: '14px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }}
                />
              </div>
            </div>

            <div style={{ marginBottom: '20px' }}>
              <label htmlFor="register-email" style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Email *</label>
              <input
                type="email"
                id="register-email" name="email" autoComplete="email" disabled={!available || loading || checking}
                value={formData.email}
                onChange={handleChange}
                required
                style={{ width: '100%', padding: '14px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }}
                placeholder="your@email.com"
              />
            </div>

            <div style={{ marginBottom: '20px' }}>
              <label htmlFor="register-phone" style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Phone (WhatsApp)</label>
              <input
                type="tel"
                id="register-phone" name="phone" autoComplete="tel" disabled={!available || loading || checking}
                value={formData.phone}
                onChange={handleChange}
                style={{ width: '100%', padding: '14px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }}
                placeholder="+5999 XXX XXXX"
              />
            </div>

            <div style={{ marginBottom: '20px' }}>
              <label htmlFor="register-password" style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Password *</label>
              <input
                type="password"
                id="register-password" name="password" autoComplete="new-password" disabled={!available || loading || checking} minLength={8}
                value={formData.password}
                onChange={handleChange}
                required
                style={{ width: '100%', padding: '14px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }}
                aria-describedby="register-password-guide"
              />
              <p id="register-password-guide" style={{ fontSize: 13, marginTop: 6 }}>Use at least 8 characters, an uppercase letter and a number.</p>
            </div>

            <div style={{ marginBottom: '25px' }}>
              <label htmlFor="register-confirmPassword" style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Confirm Password *</label>
              <input
                type="password"
                id="register-confirmPassword" name="confirmPassword" autoComplete="new-password" disabled={!available || loading || checking} minLength={8}
                value={formData.confirmPassword}
                onChange={handleChange}
                required
                style={{ width: '100%', padding: '14px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }}
              />
            </div>

            <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', marginBottom: '25px', fontSize: '13px' }}>
              <input type="checkbox" required style={{ marginTop: '3px' }} />
              <span>I agree to the <Link to="/terms" style={{ color: 'var(--muted-gold)' }}>Terms of Service</Link> and <Link to="/privacy" style={{ color: 'var(--muted-gold)' }}>Privacy Policy</Link></span>
            </label>

            <button
              type="submit"
              className="btn-shop"
              disabled={!available || loading || checking}
              style={{ width: '100%', padding: '15px', opacity: loading ? 0.7 : 1 }}
            >
              {loading ? 'Creating account...' : 'Create Account'}
            </button>
          </form>

          <div style={{ marginTop: '25px', textAlign: 'center' }}>
            <p style={{ fontSize: '14px', color: 'var(--charcoal)' }}>
              Already have an account?{' '}
              <Link to="/login" state={{ from: location.state?.from }} style={{ color: 'var(--muted-gold)', fontWeight: '500' }}>Sign in</Link>
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}

export default Register
