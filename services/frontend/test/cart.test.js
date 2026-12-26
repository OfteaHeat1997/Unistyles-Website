import test from 'node:test'
import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'

function storage() {
  const values = new Map()
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) }
}
globalThis.localStorage = storage()
globalThis.sessionStorage = storage()
globalThis.crypto ??= webcrypto
const { cartStore } = await import('../src/stores/cartStore.js')
const { saveSession, getToken, clearSession } = await import('../src/utils/session.js')
const product = { id: 1, stockQuantity: 2, inStock: true }
const item = { productId: 1, price: 110, quantity: 1, size: '38B', color: 'BEIGE', inStock: true, stockQuantity: 2 }
const answer = items => Response.json({ items })

test('rejects an HTML response, preserves the last confirmed items and blocks checkout until refreshed', async () => {
  globalThis.fetch = async () => answer([item])
  assert.equal(await cartStore.addItem(product, 1, '38B', 'BEIGE'), true)
  globalThis.fetch = async () => new Response('<html>SPA</html>')
  assert.equal(await cartStore.syncWithBackend(), false)
  assert.equal(cartStore.getItemCount(), 1)
  assert.equal(cartStore.isReady(), false)
  assert.ok(cartStore.getError())
  globalThis.fetch = async () => answer([item])
  assert.equal(await cartStore.syncWithBackend(), true)
  assert.equal(cartStore.isReady(), true)
})

test('queued changes send size and color, failures do not look like successful additions', async () => {
  const requests = []
  globalThis.fetch = async (url, opts) => {
    requests.push([opts.method, url, opts.body && JSON.parse(opts.body)])
    if (opts.method === 'POST') return Response.json({ error: 'Sold out' }, { status: 409 })
    return answer(opts.method === 'PUT' ? [{ ...item, quantity: 2 }] : [])
  }
  await Promise.all([cartStore.updateQuantity(1, 2, '38B', 'BEIGE'), cartStore.removeItem(1, '38B', 'BEIGE')])
  assert.deepEqual(requests[0][2], { productId: 1, quantity: 2, size: '38B', color: 'BEIGE' })
  assert.equal(requests[1][1], '/api/cart/remove/1?size=38B&color=BEIGE')
  assert.equal(await cartStore.addItem(product, 1, '38B', 'BEIGE'), false)
  assert.equal(cartStore.getItemCount(), 0)
  assert.equal(cartStore.getError(), 'Sold out')
})

test('remember me selects exactly one storage and logout clears both', () => {
  const login = { user: { id: 42 }, token: 'test', refreshToken: 'refresh' }
  saveSession(login, false)
  assert.equal(localStorage.getItem('token'), null)
  assert.equal(getToken(), 'test')
  saveSession(login, true)
  assert.equal(sessionStorage.getItem('token'), null)
  assert.equal(localStorage.getItem('token'), 'test')
  clearSession()
  assert.equal(getToken(), null)
})

test('offers previous guest lines once, without silently adding or reviving removed items', async () => {
  const guest = webcrypto.randomUUID()
  const old = { id: 1, quantity: 1, size: '38B', color: 'BEIGE', name: 'Bra', price: 1 }
  const storeModule = '../src/stores/cartStore.js'
  localStorage.setItem('cart_id', guest)
  localStorage.setItem('unistyles_cart', JSON.stringify({owner: guest, items: [old]}))
  const methods = []
  globalThis.fetch = async (_, options) => {
    methods.push(options.method)
    return answer(options.method === 'POST' ? [item] : [])
  }
  const { cartStore: fresh } = await import(storeModule + '?recovery')
  await fresh.syncWithBackend()
  assert.equal(fresh.getItemCount(), 0)
  assert.equal(fresh.previousItems().length, 1)
  assert.ok(methods.every(m => m === 'GET'))
  await fresh.addItem({ id: 1 }, 1, '38B', 'BEIGE')
  assert.equal(fresh.getTotal(), 110)
  assert.equal(fresh.previousItems().length, 0)
  await fresh.removeItem(1, '38B', 'BEIGE')
  const { cartStore: after } = await import(storeModule + '?removed')
  await after.syncWithBackend()
  assert.equal(after.previousItems().length, 0)
  localStorage.setItem('unistyles_cart', JSON.stringify({owner: webcrypto.randomUUID(), items: [old]}))
  const { cartStore: other } = await import(storeModule + '?unrelated')
  await other.syncWithBackend()
  assert.equal(other.previousItems().length, 0)
})
