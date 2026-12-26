// API Configuration
import cartService from '../services/cartService.js'
import { getSession, clearSession, rotateSession } from './session.js'
const API_BASE_URL = '/api'

// API helper for making requests
async function request(endpoint, options = {}) {
  const url = `${API_BASE_URL}${endpoint}`

  const config = {
    headers: {
      'Content-Type': 'application/json',
      ...options.headers
    },
    ...options
  }

  try {
    const response = await fetch(url, config)
    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.message || 'Something went wrong')
    }

    return data
  } catch (error) {
    console.error('API Error:', error)
    throw error
  }
}

// API methods
export const api = {
  // Products
  getProducts: (category) => request(`/products${category ? `?category=${category}` : ''}`),
  getProduct: (id) => request(`/products/${id}`),

  // Categories
  getCategories: () => request('/categories'),

  // Cart
  getCart: cartService.fetchCart,
  addToCart: cartService.addToCart,
  updateCartItem: cartService.updateCartItem,
  removeFromCart: cartService.removeFromCart,
  createOrder: (orderData) =>
    request('/orders', {
      method: 'POST',
      body: JSON.stringify(orderData)
    }),
  getOrder: (id) => request(`/orders/${id}`),

  // Auth
  login: (email, password) =>
    request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    }),
  register: (userData) =>
    request('/auth/register', {
      method: 'POST',
      body: JSON.stringify(userData)
    }),

  // Newsletter
  subscribe: (email) =>
    request('/newsletter/subscribe', {
      method: 'POST',
      body: JSON.stringify({ email })
    })
}

export default api

export const SESSION_CHANGE = 'unistyles:session-change'
const renewals = new Map()
const changed = () => globalThis.window?.dispatchEvent(new Event(SESSION_CHANGE))
const sessionEnded = () => Object.assign(new Error('Your session ended. Please sign in again.'), { status: 401 })

// Account requests never cache private responses and never send a token to
// a URL controlled by a caller or by a redirect.
export async function accountRequest(path, { method = 'POST', body, token, signal, timeout = 15000 } = {}) {
  const controller = new AbortController()
  const cancel = () => controller.abort()
  if (signal?.aborted) cancel()
  signal?.addEventListener('abort', cancel, { once: true })
  const timer = setTimeout(cancel, timeout)
  try {
    const response = await fetch('/api/' + path, {
      method, signal: controller.signal, cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
      headers: { ...(body && { 'Content-Type': 'application/json' }), ...(token && { Authorization: 'Bearer ' + token }) },
      body: body && JSON.stringify(body)
    })
    const data = await response.json().catch(() => null)
    if (!response.ok || !data || typeof data !== 'object') {
      const fallback = response.status === 429 ? 'Too many requests. Please wait and try again.' : 'The account service is unavailable. Try again.'
      throw Object.assign(new Error(data?.error || data?.errors?.[0]?.msg || fallback), {
        status: response.status, needsVerification: data?.needsVerification === true
      })
    }
    return data
  } catch (error) {
    if (signal?.aborted || error.status) throw error
    throw new Error('Unable to reach the account service. Check your connection and try again.')
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}

function sameLogin(expected) {
  const current = getSession()
  if (!current || current.id !== expected?.id || current.userId !== expected.userId) throw sessionEnded()
  return current
}

export function invalidateSession(previous) {
  if (clearSession(previous)) changed()
}

async function revoke(session) {
  const result = await accountRequest('auth/logout', {
    token: session.token, body: { refreshToken: session.refreshToken }, timeout: 6000
  })
  return result.message === 'Logged out successfully'
}

export async function logoutSession(expected) {
  const current = getSession()
  if (!current || current.id !== expected?.id) return false
  // Capture both credentials, even when the access token has expired. Local
  // sign-out cannot depend on a working network or wait for the POST to finish.
  invalidateSession(current)
  try { return await revoke(current) } catch { return false }
}

export function renewSession(previous) {
  if (!previous) return Promise.reject(sessionEnded())
  if (renewals.has(previous.id)) return renewals.get(previous.id)
  const renew = async () => {
    const current = sameLogin(previous)
    if (current.refreshToken !== previous.refreshToken) return current
    let tokens
    try {
      tokens = await accountRequest('auth/refresh', { body: { refreshToken: current.refreshToken } })
    } catch (error) {
      const latest = sameLogin(current)
      if (latest.refreshToken !== current.refreshToken) return latest
      if (error.status === 401) {
        invalidateSession(current)
        throw sessionEnded()
      }
      throw error
    }
    const updated = rotateSession(current, tokens)
    if (!updated) {
      // Logout or a different login won this race. Do not revive the old user.
      if (getSession()?.refreshToken !== tokens.refreshToken) revoke(tokens).catch(() => {})
      throw sessionEnded()
    }
    changed()
    return updated
  }
  // Serialize the shared refresh token across tabs, not just within React.
  const task = previous.remember && globalThis.navigator?.locks?.request
    ? navigator.locks.request('unistyles:renew:' + previous.id, renew) : renew()
  const pending = task.finally(() => renewals.delete(previous.id))
  renewals.set(previous.id, pending)
  return pending
}

export async function sessionRequest(expected, path, options = {}) {
  let session = sameLogin(expected)
  let renewed = false
  if (session.expiresAt <= Date.now()) {
    session = await renewSession(session)
    renewed = true
  }
  const attempt = async () => {
    const response = await accountRequest(path, { ...options, token: session.token })
    sameLogin(session)
    return response
  }
  try {
    return await attempt()
  } catch (error) {
    if (error.status !== 401 || options.signal?.aborted) throw error
    const latest = sameLogin(session)
    if (renewed && latest.token === session.token) {
      invalidateSession(session)
      throw sessionEnded()
    }
    session = latest.token !== session.token ? latest : await renewSession(latest)
    try { return await attempt() } catch (retryError) {
      if (retryError.status === 401) invalidateSession(session)
      throw retryError
    }
  }
}
