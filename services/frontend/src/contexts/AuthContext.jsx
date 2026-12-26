import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react'
import { cartStore } from '../stores/cartStore'
import { SESSION_KEY, getSession, saveSession } from '../utils/session'
import { SESSION_CHANGE, accountRequest, sessionRequest, renewSession, invalidateSession, logoutSession } from '../utils/api'

const AuthContext = createContext(null)
const endedMessage = 'Your session ended. Please sign in again.'
const unavailable = 'We could not verify your session. Check your connection and try again.'

export function AuthProvider({ children }) {
  const [session, setSession] = useState(getSession)
  const current = useRef(session)
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(!!session)
  const [error, setError] = useState(null)
  const [retry, setRetry] = useState(0)
  const [signingOut, setSigningOut] = useState(false)
  const attempt = useRef(0)
  const clearError = useCallback(() => setError(null), [])
  const retrySession = useCallback(() => setRetry(n => n + 1), [])

  const syncSession = useCallback(() => {
    const next = getSession()
    const previous = current.current
    if (previous?.id === next?.id && previous?.token === next?.token) return
    current.current = next
    setSession(next)
    if (previous?.id !== next?.id) {
      attempt.current++
      setUser(null)
      setLoading(!!next)
      setError(next ? null : endedMessage)
      cartStore.resetSession()
    } else if (next) {
      cartStore.syncWithBackend()
    }
  }, [])

  useEffect(() => {
    const storage = event => {
      if (event.key === SESSION_KEY || event.key === null) syncSession()
    }
    const resume = () => {
      syncSession()
      if (current.current && (!user || current.current.expiresAt <= Date.now())) retrySession()
    }
    window.addEventListener('storage', storage)
    window.addEventListener(SESSION_CHANGE, syncSession)
    window.addEventListener('online', resume)
    window.addEventListener('pageshow', resume)
    window.addEventListener('focus', resume)
    syncSession()
    return () => {
      window.removeEventListener('storage', storage)
      window.removeEventListener(SESSION_CHANGE, syncSession)
      window.removeEventListener('online', resume)
      window.removeEventListener('pageshow', resume)
      window.removeEventListener('focus', resume)
    }
  }, [syncSession, retrySession, user])

  // Only a verified server response may populate the account UI. A token
  // rotation keeps the same session ID and must not reset an edited form.
  const sessionId = session?.id
  useEffect(() => {
    const initial = current.current
    if (!initial || initial.id !== sessionId) return
    const controller = new AbortController()
    setLoading(true)
    sessionRequest(initial, 'auth/me', { method: 'GET', signal: controller.signal }).then(data => {
      if (controller.signal.aborted || current.current?.id !== initial.id) return
      if (data.user?.id !== initial.userId) {
        const latest = getSession()
        if (latest?.id === initial.id) invalidateSession(latest)
        return
      }
      setUser(data.user)
      clearError()
    }).catch(err => {
      if (controller.signal.aborted || current.current?.id !== initial.id) return
      if ([401, 403, 404].includes(err.status)) invalidateSession(initial)
      else {
        setUser(null)
        setError(unavailable)
      }
    }).finally(() => {
      if (!controller.signal.aborted && current.current?.id === initial.id) setLoading(false)
    })
    return () => controller.abort()
  }, [sessionId, retry, clearError])

  useEffect(() => {
    if (!session) return
    let disposed = false
    const lifetime = session.expiresAt - Date.now()
    const early = Math.min(60000, Math.max(0, lifetime / 5))
    const renew = async () => {
      try {
        await renewSession(session)
        if (current.current?.id === session.id && !user) retrySession()
      } catch {
        if (disposed || current.current?.id !== session.id) return
        const remaining = session.expiresAt - Date.now()
        if (remaining <= 0) {
          setUser(null)
          setError(unavailable)
        }
        // A temporary outage must not erase a valid refresh token.
        timer = setTimeout(renew, remaining > 0 ? Math.min(30000, remaining) : 30000)
      }
    }
    let timer = setTimeout(renew, Math.max(0, lifetime - early))
    return () => { disposed = true; clearTimeout(timer) }
  }, [session, user, retrySession])

  const login = async (email, password, remember = false) => {
    clearError()
    const sequence = ++attempt.current
    try {
      const data = await accountRequest('auth/login', { body: { email: email.trim(), password } })
      if (sequence !== attempt.current) return { success: false, error: 'Sign-in was cancelled.' }
      const next = saveSession(data, remember)
      current.current = next
      setSession(next)
      setUser(data.user)
      setLoading(false)
      await cartStore.mergeGuestCart()
      if (current.current?.id !== next.id) return { success: false, error: endedMessage }
      return { success: true, user: data.user }
    } catch (e) {
      return { success: false, error: e.message, needsVerification: e.needsVerification }
    }
  }

  const register = async body => {
    clearError()
    try {
      const result = await accountRequest('auth/register', { body })
      if (!result.message && !result.needsVerification) throw new Error('Registration could not be confirmed. Please try again.')
      return { success: true, needsVerification: !!result.needsVerification }
    } catch (e) { return { success: false, error: e.message } }
  }

  const logout = async () => {
    const previous = current.current
    ++attempt.current
    setSigningOut(true)
    const result = logoutSession(previous)
    syncSession()
    clearError()
    const confirmed = await result
    setSigningOut(false)
    if (!current.current && !confirmed) setError('Signed out on this device. We could not confirm sign-out on the server.')
    return confirmed
  }

  const endSession = () => {
    const active = getSession()
    if (active && active.id === session?.id) invalidateSession(active)
    clearError()
  }

  const request = useCallback((path, options) => sessionRequest(session, path, options), [session])
  const updateProfile = async body => {
    try {
      const data = await request('users/profile', { method: 'PUT', body })
      if (!session || data.user?.id !== user?.id || current.current?.id !== session.id) throw new Error(endedMessage)
      const updated = { ...user, ...data.user }
      setUser(updated)
      return { success: true, user: updated }
    } catch (e) { return { success: false, error: e.message } }
  }
  const value = {
    user, loading, token: user ? session?.token : null, error, sessionId,
    isAuthenticated: !!user, isAdmin: user?.role === 'admin', signingOut,
    canRetrySession: !!session && !user && !loading,
    login, register, logout, updateProfile, clearError, retrySession, request, endSession,
    refreshToken: async () => {
      try { await renewSession(session); return true } catch { return false }
    }
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('AuthProvider is required')
  return value
}
export default AuthContext
