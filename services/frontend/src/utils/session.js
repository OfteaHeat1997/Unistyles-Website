// An unchecked Remember me box confines the session to this tab.
export function sessionStorageForUser() {
  return sessionStorage.getItem('token') ? sessionStorage : localStorage
}
export const getToken = () => sessionStorageForUser().getItem('token')
export const getRefreshToken = () => sessionStorageForUser().getItem('refreshToken')
export function clearSession() {
  for (const storage of [sessionStorage, localStorage]) {
    for (const key of ['token', 'refreshToken', 'user']) storage.removeItem(key)
  }
}
export function saveSession(data, remember) {
  if (!data.token || !data.user?.id) throw new Error('Invalid sign-in response.')
  clearSession()
  const storage = remember ? localStorage : sessionStorage
  storage.setItem('token', data.token)
  if (data.refreshToken) storage.setItem('refreshToken', data.refreshToken)
  storage.setItem('user', JSON.stringify(data.user))
}
