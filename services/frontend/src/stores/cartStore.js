import * as cartService from '../services/cartService.js'
import { getToken } from '../utils/session.js'

const listeners = new Set()
const key = 'unistyles_cart'
let cart = []
let previous = []
let previousOwner = null
const previousForGuest = () => !getToken() && previousOwner && previousOwner === cartService.getCurrentCartId() ? previous : []
function saveGuest() {
  try {
    if (!getToken()) {
      localStorage.setItem(key, JSON.stringify({
        version: 2, owner: cartService.getCurrentCartId(), items: cart, previous: previousForGuest()
      }))
    } else localStorage.removeItem(key)
  } catch { /* The cart is still stored on the server. */ }
}
let pending = 0
let error = ''
let queue = Promise.resolve()
let version = 0
let validated = false
const same = (item, id, size, color) => String(item.id) === String(id)
  && (item.size || '') === (size || '') && (item.color || '') === (color || '')

function apply(data) {
  if (!Array.isArray(data?.items)) throw new Error('Invalid cart response')
  cart = data.items.map(item => ({
    id: item.productId, ref: item.ref || item.sku, name: item.name, price: Number(item.price),
    size: item.size || '', color: item.color || '', quantity: Number(item.quantity),
    image: item.image, stockQuantity: item.stockQuantity, inStock: item.inStock
  }))
  validated = true
  error = ''
  // The commerce API uses a different Redis instance. Offer an explicit
  // recovery for a previous guest cart. Never replay actions or trust prices.
  previous = previousForGuest().filter(line => !cart.some(item => same(item, line.id, line.size, line.color)))
  saveGuest()
}

function notify() {
  listeners.forEach(listener => listener(cart))
}

// Serialize changes, including the initial GET. A failed request never becomes an empty cart.
function request(operation) {
  const identity = version
  pending++
  notify()
  const run = async () => {
    try {
      if (identity !== version) return false
      const result = await operation()
      if (identity !== version) return false
      apply(result)
      return true
    } catch (e) {
      if (identity === version) {
        validated = false
        error = e.cartMessage || 'We could not confirm your cart. Refresh it before trying again.'
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('cart-error', { detail: error }))
      }
      return false
    } finally {
      pending--
      notify()
    }
  }
  queue = queue.then(run, run)
  return queue
}

function resetIdentity() {
  version++
  previous = []
  previousOwner = null
  cart = []
  validated = false
  error = ''
  notify()
}

export const cartStore = {
  getCart: () => cart,
  previousItems: previousForGuest,
  dismissPrevious() {
    previous = []
    saveGuest()
    notify()
  },
  getItemCount: () => cart.reduce((total, item) => total + item.quantity, 0),
  getTotal: () => cart.reduce((total, item) => total + item.price * item.quantity, 0),
  getQuantity: (id, size, color) => cart.find(item => same(item, id, size, color))?.quantity || 0,
  isPending: () => pending > 0,
  getError: () => error,
  isReady: () => validated && !pending && cart.every(i => i.inStock !== false && (i.stockQuantity == null || i.quantity <= i.stockQuantity)),
  subscribe(listener) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  syncWithBackend: () => request(cartService.fetchCart),
  addItem: (product, quantity = 1, size = '', color = '') => request(async () => {
    const target = cartStore.getQuantity(product.id, size, color) + quantity
    if (product.inStock === false || !Number.isInteger(quantity) || quantity <= 0 ||
        target > 99 || (product.stockQuantity != null && target > product.stockQuantity)) {
      throw Object.assign(new Error(), {cartMessage:'Check the available quantity and the items already in your cart.'})
    }
    const data = await cartService.addToCart(product.id, quantity, size || null, color || null)
    if (!data.items?.some(i => same({...i, id:i.productId}, product.id, size, color) && i.quantity >= quantity)) {
      throw new Error('Cart change was not confirmed')
    }
    return data
  }),
  updateQuantity: (id, quantity, size = '', color = '') => quantity <= 0
    ? cartStore.removeItem(id, size, color)
    : request(() => cartService.updateCartItem(id, quantity, size || null, color || null)),
  removeItem: (id, size = '', color = '') => request(() => cartService.removeFromCart(id, size || null, color || null)),
  clearCart: () => request(cartService.clearCart),
  mergeGuestCart() {
    resetIdentity()
    return request(async () => (await cartService.mergeCart()) || cartService.fetchCart())
  },
  resetSession() {
    resetIdentity()
    return cartStore.syncWithBackend()
  },
  initialize() {
    if (!getToken() && !cartService.getCurrentCartId()) {
      validated = true
      return Promise.resolve(true)
    }
    try {
      const saved = JSON.parse(localStorage.getItem(key))
      if (!getToken() && saved?.owner && saved.owner === cartService.getCurrentCartId() && Array.isArray(saved.items)) {
        cart = saved.items
        previousOwner = saved.owner
        const candidates = saved.version === 2 ? saved.previous : saved.items
        if (Array.isArray(candidates)) previous = candidates.filter(item =>
          Number.isSafeInteger(Number(item?.id)) && Number(item.id) > 0 &&
          typeof item.name === 'string' && Number.isInteger(item.quantity) && item.quantity > 0 &&
          item.quantity <= 99 && typeof (item.color ?? '') === 'string' && typeof (item.size ?? '') === 'string'
        ).slice(0, 100)
      }
    } catch { /* Ignore malformed snapshots. */ }
    return cartStore.syncWithBackend()
  }
}

cartStore.initialize()
export default cartStore
