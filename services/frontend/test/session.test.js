import test, { beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { accountReturnPath, getSession, getToken, getRefreshToken, saveSession, rotateSession, clearSession } from '../src/utils/session.js'
import { sessionRequest, accountRequest, renewSession, logoutSession } from '../src/utils/api.js'

function storage() {
  const values = new Map()
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key)
  }
}
const originals = new Map()
function mock(key, value) {
  originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
}
const login = id => ({ token: 'access-' + id, refreshToken: 'refresh-' + id, user: { id }, expiresIn: 900 })
const renewed = { token: 'rotated', refreshToken: 'next', expiresIn: 60 }
const reply = (data, status = 200) => Response.json(data, { status })

beforeEach(() => {
  mock('localStorage', storage())
  mock('sessionStorage', storage())
  mock('fetch', async () => { throw new Error('Unexpected request') })
  mock('crypto', webcrypto)
})
afterEach(() => {
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor)
    else delete globalThis[key]
  }
  originals.clear()
})

test('old credentials require sign-in, and never authenticate a stored profile', () => {
  localStorage.setItem('token', 'old')
  localStorage.setItem('user', '{"id":"old"}')
  assert.equal(getSession(), null)
  assert.equal(localStorage.getItem('user'), null)
})

test('a private account and its logout do not overwrite another tab’s remembered user', () => {
  const rememberedTab = sessionStorage
  saveSession(login('a'), true)
  globalThis.sessionStorage = storage()
  saveSession(login('b'), false)
  assert.equal(getToken(), 'access-b')
  clearSession()
  assert.equal(getToken(), null)
  globalThis.sessionStorage = rememberedTab
  assert.equal(getToken(), 'access-a')
  assert.equal(getRefreshToken(), 'refresh-a')
})

test('remembered account replacement cannot move another tab onto the new identity', () => {
  const first = sessionStorage
  const previous = saveSession(login('a'), true)
  const second = storage()
  globalThis.sessionStorage = second
  assert.equal(getToken(), 'access-a')
  saveSession(login('b'), true)
  globalThis.sessionStorage = first
  assert.equal(getToken(), null)
  assert.equal(clearSession(previous), false)
  assert.equal(rotateSession(previous, renewed), null)
  globalThis.sessionStorage = second
  assert.equal(getToken(), 'access-b')
})

test('a stale profile response never returns to a new login', async () => {
  const old = saveSession(login('a'), false)
  let finish
  globalThis.fetch = () => new Promise(resolve => { finish = resolve })
  const pending = sessionRequest(old, 'users/profile', { method: 'PUT', body: { firstName: 'Example' } })
  saveSession(login('b'), false)
  finish(reply({ user: { id: 'a' } }))
  await assert.rejects(pending, { status: 401 })
  assert.equal(getToken(), 'access-b')
})

test('concurrent 401s rotate the pair only once and retry only with the renewed access token', async () => {
  const previous = saveSession(login('a'), false)
  let calls = 0
  globalThis.fetch = async (path, options) => {
    if (path === '/api/auth/refresh') {
      calls++
      assert.equal(JSON.parse(options.body).refreshToken, previous.refreshToken)
      return reply(renewed)
    }
    return options.headers.Authorization === 'Bearer rotated' ? reply({ ok: true }) : reply({ error: 'expired' }, 401)
  }
  const responses = await Promise.all([sessionRequest(previous, 'auth/me'), sessionRequest(previous, 'users/orders')])
  assert.deepEqual(responses, [{ok: true}, {ok: true}])
  assert.equal(calls, 1)
  assert.equal(getRefreshToken(), renewed.refreshToken)
  assert.ok(getSession().expiresAt <= Date.now() + 60000)
})

test('a second tab reuses the already rotated pair when it obtains the browser lock', async () => {
  const first = saveSession(login('a'), true)
  mock('navigator', { locks: { request: async (name, action) => {
    assert.ok(name.endsWith(first.id))
    rotateSession(first, renewed)
    return action()
  } } })
  assert.equal((await renewSession(first)).token, renewed.token)
})

test('a temporary renewal failure retains both credentials while a revoked grant ends the session', async () => {
  const previous = saveSession(login('a'), true)
  globalThis.fetch = async () => reply({ error: 'Unavailable' }, 503)
  await assert.rejects(renewSession(previous), { status: 503 })
  assert.equal(getToken(), previous.token)
  assert.equal(getRefreshToken(), previous.refreshToken)
  globalThis.fetch = async () => reply({ error: 'Rejected' }, 401)
  await assert.rejects(renewSession(previous), { status: 401 })
  assert.equal(getToken(), null)
})

test('offline logout clears locally before waiting and reports the missing remote confirmation', async () => {
  const previous = saveSession(login('a'), false)
  let options
  globalThis.fetch = async (path, init) => { options = init; throw new Error('offline') }
  const pending = logoutSession(previous)
  assert.equal(getToken(), null)
  assert.equal(await pending, false)
  assert.equal(options.headers.Authorization, 'Bearer access-a')
  assert.equal(JSON.parse(options.body).refreshToken, 'refresh-a')
})

test('logout with an expired access token still supplies the refresh credential', async () => {
  const previous = saveSession({ ...login('a'), expiresIn: 0.001 }, true)
  await new Promise(resolve => setTimeout(resolve, 3))
  globalThis.fetch = async (path, options) => {
    assert.equal(path, '/api/auth/logout')
    assert.equal(JSON.parse(options.body).refreshToken, previous.refreshToken)
    return reply({ message: 'Logged out successfully' })
  }
  assert.equal(await logoutSession(previous), true)
  assert.equal(getToken(), null)
})

test('a late renewal after sign-out cannot restore credentials and is revoked', async () => {
  const previous = saveSession(login('a'), false)
  const revoked = []
  let finish
  globalThis.fetch = (path, options) => {
    if (path.endsWith('/refresh')) return new Promise(resolve => { finish = resolve })
    revoked.push(JSON.parse(options.body).refreshToken)
    return Promise.resolve(reply({ message: 'Logged out successfully' }))
  }
  const pending = renewSession(previous)
  await logoutSession(previous)
  finish(reply(renewed))
  await assert.rejects(pending, { status: 401 })
  assert.equal(getSession(), null)
  assert.deepEqual(revoked, ['refresh-a', 'next'])
})

test('invalid current password and temporary mail outages are not session expiry', async () => {
  const current = saveSession(login('a'), false)
  globalThis.fetch = async () => reply({ error: 'Current password is incorrect' }, 400)
  await assert.rejects(sessionRequest(current, 'users/password', { method: 'PUT' }), /password is incorrect/)
  assert.equal(getToken(), current.token)
  globalThis.fetch = async () => reply({ error: 'Account email is unavailable' }, 503)
  await assert.rejects(accountRequest('auth/forgot-password'), /email is unavailable/)
})

test('a second 401 stops after a single retry, and invalid HTML never counts as success', async () => {
  const current = saveSession(login('a'), false)
  let calls = 0
  globalThis.fetch = async path => {
    calls++
    return path.endsWith('refresh') ? reply(renewed) : reply({ error: 'Revoked' }, 401)
  }
  await assert.rejects(sessionRequest(current, 'auth/me'), { status: 401 })
  assert.equal(calls, 3)
  assert.equal(getToken(), null)
  globalThis.fetch = async () => new Response('<html>unavailable</html>')
  await assert.rejects(accountRequest('auth/register'), /unavailable/)
})

test('safe sign-in destinations keep customer filters and the pack/driver handoff', () => {
  const target = { pathname: '/checkout', search: '?step=delivery', hash: '#pickup' }
  assert.deepEqual(accountReturnPath(target, 'customer'), target)
  assert.equal(accountReturnPath(target, 'pack'), '/admin/delivery')
  assert.equal(accountReturnPath(undefined, 'driver'), '/admin/delivery')
  assert.equal(accountReturnPath({ pathname: '//other.example/' }), '/')
  assert.equal(accountReturnPath({ pathname: '/login' }), '/')
})

test('an expired session rotates before a private request, without sending the stale access token', async () => {
  const session = saveSession({ ...login('a'), expiresIn: 0.001 }, false)
  await new Promise(resolve => setTimeout(resolve, 3))
  const calls = []
  globalThis.fetch = async (path, options) => {
    calls.push([path, options.headers.Authorization])
    return path.endsWith('refresh') ? reply(renewed) : reply({ orders: [{ itemCount: 2 }] })
  }
  assert.equal((await sessionRequest(session, 'orders?page=1&limit=10', { method: 'GET' })).orders[0].itemCount, 2)
  assert.deepEqual(calls, [['/api/auth/refresh', undefined], ['/api/orders?page=1&limit=10', 'Bearer rotated']])
})
