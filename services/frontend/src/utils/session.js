// A tab stays bound to its original login. It must not silently switch to a
// different remembered account after logout, token renewal or a storage event.
export const SESSION_KEY = 'unistyles.session.v2'
const tabKey = 'unistyles.session.binding'
const guest = 'guest'
const privateTab = 'private'

function read(storage) {
  const raw = storage.getItem(SESSION_KEY)
  if (!raw) return null
  try {
    const value = JSON.parse(raw)
    if (value?.id && value.userId && value.token && value.refreshToken && Number.isFinite(value.expiresAt)) return value
  } catch { /* A damaged session cannot be authenticated. */ }
  return null
}

function remove(storage) {
  for (const key of ['token', 'refreshToken', 'user', SESSION_KEY]) storage.removeItem(key)
}

export function getSession() {
  try {
    let binding = sessionStorage.getItem(tabKey)
    if (!binding) {
      // The former, non-rotating sessions require a fresh sign-in. Never
      // migrate an unverified profile or fall through to a different account.
      const legacyTab = sessionStorage.getItem('token') && !sessionStorage.getItem(SESSION_KEY)
      if (legacyTab) remove(sessionStorage)
      if (!localStorage.getItem(SESSION_KEY) && (localStorage.getItem('token') || localStorage.getItem('refreshToken'))) remove(localStorage)
      binding = legacyTab ? guest : read(localStorage)?.id || guest
      sessionStorage.setItem(tabKey, binding)
    }
    if (binding === guest) return null
    if (binding === privateTab) return read(sessionStorage)
    const saved = read(localStorage)
    return saved?.id === binding ? saved : null
  } catch { return null }
}

export const getToken = () => getSession()?.token || null
export const getRefreshToken = () => getSession()?.refreshToken || null

function credentials(data) {
  if (!data?.token || !data.refreshToken) throw new Error('The sign-in response was incomplete. Please try again.')
  const seconds = Number(data.expiresIn)
  const lifetime = Number.isFinite(seconds) && seconds > 0 ? seconds : 15 * 60
  return { token: data.token, refreshToken: data.refreshToken, expiresAt: Date.now() + lifetime * 1000 }
}

function persist(session) {
  const storage = session.remember ? localStorage : sessionStorage
  // Existing store clients can still read the access token. Readers here use
  // one record so a rotating pair can never be assembled from two sessions.
  storage.setItem('token', session.token)
  storage.setItem(SESSION_KEY, JSON.stringify(session))
  return session
}

export function saveSession(data, remember = false) {
  if (!data?.user?.id) throw new Error('The sign-in response was incomplete. Please try again.')
  const session = { ...credentials(data), id: crypto.randomUUID(), userId: data.user.id, remember: !!remember }
  try {
    if (remember) remove(sessionStorage)
    sessionStorage.setItem(tabKey, remember ? session.id : privateTab)
    return persist(session)
  } catch {
    throw new Error('Sign-in needs browser storage. Allow it for this site and try again.')
  }
}

export function rotateSession(previous, data) {
  const current = getSession()
  if (!current || current.id !== previous.id || current.refreshToken !== previous.refreshToken) return null
  return persist({ ...current, ...credentials(data) })
}

export function clearSession(expected = getSession()) {
  const current = getSession()
  if (!expected || current?.id !== expected.id || current.refreshToken !== expected.refreshToken) return false
  sessionStorage.setItem(tabKey, guest)
  remove(current.remember ? localStorage : sessionStorage)
  return true
}
// Only return to an internal route, preserving e.g. checkout or search filters.
export function accountReturnPath(from, role) {
  if (role === 'pack' || role === 'driver') return '/admin/delivery'
  const path = from?.pathname
  if (typeof path !== 'string' || !/^\/(?![\\/])/.test(path) || ['/login', '/register', '/reset-password', '/verify-email'].includes(path)) return '/'
  return { pathname: path, search: from.search || '', hash: from.hash || '' }
}
