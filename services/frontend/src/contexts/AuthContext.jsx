import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react'
import { cartStore } from '../stores/cartStore'
import { clearSession, getToken, getRefreshToken, saveSession, sessionStorageForUser } from '../utils/session'

const AuthContext = createContext(null)

async function send(path, { method = 'POST', body, token } = {}) {
  const response = await fetch('/api/' + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && {Authorization: 'Bearer ' + token}) },
    body: body && JSON.stringify(body)
  })
  const data = await response.json().catch(() => null)
  if (!data || !response.ok) {
    throw Object.assign(new Error(data?.error || data?.errors?.[0]?.msg || 'The account service is unavailable. Try again.'), {
      status: response.status, needsVerification: data?.needsVerification === true
    })
  }
  return data
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [token, setToken] = useState(getToken)
  const activeRenewal = useRef(null)
  const clearError = useCallback(() => setError(null), [])
  const forget = useCallback(() => {
    clearSession()
    setToken(null)
    setUser(null)
    cartStore.resetSession()
  }, [])
  const refreshToken = useCallback(() => {
    if (activeRenewal.current) return activeRenewal.current
    const refresh = getRefreshToken()
    if (!refresh) return Promise.resolve(false)
    activeRenewal.current = send('auth/refresh', { body: { refreshToken: refresh } })
      .then(data => {
        if (getRefreshToken() !== refresh || !data.token || !data.refreshToken) return false
        const storage = sessionStorageForUser()
        storage.setItem('token', data.token)
        storage.setItem('refreshToken', data.refreshToken)
        setToken(data.token)
        return true
      })
      .catch(e => { if (e.status === 401 && getRefreshToken() === refresh) forget(); return false })
      .finally(() => { activeRenewal.current = null })
    return activeRenewal.current
  }, [forget])

  useEffect(() => {
    let current = true
    async function init() {
      const initial = getToken()
      if (!initial) return
      try {
        const data = await send('auth/me', { method: 'GET', token: initial })
        if (!data.user?.id) throw new Error('Unable to verify your account.')
        if (current && getToken() === initial) setUser(data.user)
      } catch (e) {
        if (!current || getToken() !== initial) return
        if (e.status === 401 && getRefreshToken()) {
          if (await refreshToken()) cartStore.syncWithBackend()
        } else if ([401,403,404].includes(e.status)) forget()
        else setError('Unable to verify your session. Please try again.')
      }
    }
    init().finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [token, forget, refreshToken])

  const login = async (email, password, remember = false) => {
    clearError()
    try {
      const data = await send('auth/login', { body: { email, password } })
      saveSession(data, remember)
      setToken(data.token)
      setUser(data.user)
      await cartStore.mergeGuestCart()
      return { success: true, user: data.user }
    } catch (e) {
      setError(e.message)
      return { success: false, error: e.message, needsVerification: e.needsVerification }
    }
  }
  const register = async body => {
    clearError()
    try {
      await send('auth/register', { body })
      return { success: true, needsVerification: true }
    } catch (e) { setError(e.message); return { success: false, error: e.message } }
  }
  const logout = async () => {
    const current = getToken()
    const refresh = getRefreshToken()
    forget()
    clearError()
    if (!current) return true
    try {
      await send('auth/logout', { token: current, body: { refreshToken: refresh } })
      return true
    } catch { setError('Signed out here. Remote sign-out could not be confirmed.'); return false }
  }
  const updateProfile = async body => {
    try {
      const data = await send('users/profile', { method: 'PUT', body, token: getToken() })
      const updated = { ...user, ...data.user }
      setUser(updated)
      sessionStorageForUser().setItem('user', JSON.stringify(updated))
      return { success: true, user: updated }
    } catch (e) { return { success: false, error: e.message } }
  }
  const value = { user, loading, token, error, isAuthenticated: !!user, isAdmin: user?.role === 'admin',
    login, register, logout, updateProfile, clearError, refreshToken }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('AuthProvider is required')
  return value
}
export default AuthContext
