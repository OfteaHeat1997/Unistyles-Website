import { homeDeliveryOpen, zoneClosed } from './deliveryAvailability.js'

export function cartSignature(items) {
  return JSON.stringify(items.map(({ id, size, color, quantity, price }) => [id, size || '', color || '', quantity, Number(price)]))
}

export function checkoutAmounts(subtotal, deliveryFee, discount) {
  if ([subtotal, deliveryFee, discount].some(value => !Number.isFinite(value) || value < 0)) return null
  const amounts = [subtotal, deliveryFee, discount].map(n => Math.round(n * 100))
  if (amounts[2] > amounts[0]) return null
  return {
    subtotal: amounts[0] / 100, deliveryFee: amounts[1] / 100, discount: amounts[2] / 100,
    total: (amounts[0] + amounts[1] - amounts[2]) / 100
  }
}

export function selectedAddress(picked, areas) {
  const match = areas.find(n => n.name.toLowerCase() === picked.area?.trim().toLowerCase())
  return { address: picked.street, lat: picked.lat, lng: picked.lng, area: match?.name || '' }
}

export const orderNumberPattern = /^UNI-\d{6}-\d{4}$/
export const orderIdPattern = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i

export function verifiedPaymentState(data, { limited = false } = {}) {
  // A receipt-only payment return intentionally has no customer or order details.
  if (!data || (!(limited && data.orderNumber == null) && !orderNumberPattern.test(data.orderNumber))) return 'error'
  if (data.orderStatus === 'cancelled' || ['refunded', 'cancelled'].includes(data.paymentStatus)) return 'closed'
  if (data.paymentStatus === 'paid') return 'success'
  if (['failed', 'expired'].includes(data.paymentStatus)) return 'failed'
  if (data.paymentStatus === 'pending') return 'pending'
  return 'error'
}

export function sentooLink(value) {
  try {
    const url = new URL(value)
    return !url.username && !url.password && ['https://pay.sentoo.io', 'https://pay.sandbox.sentoo.io'].includes(url.origin) ? url.href : null
  } catch { return null }
}

export async function checkoutRequest(path, options = {}) {
  const response = await fetch('/api/' + path, { cache: 'no-store', ...options })
  let data
  try { data = await response.json() } catch {
    throw new Error('The store could not verify the request. Please retry or contact us.')
  }
  if (!response.ok) {
    throw Object.assign(new Error(data?.error || data?.errors?.[0]?.msg || 'Please try again.'), { status: response.status })
  }
  return data
}

export function fulfilmentQuote({ quote, pickup, runId, subtotal, discount, delivery }) {
  const homeDeliveryAvailable = homeDeliveryOpen(delivery, quote)
  const selectedZone = pickup ? null : quote?.zone
  const area = pickup ? 'Pickup' : selectedZone?.name
  const runs = Array.isArray(quote?.runs) ? quote.runs : []
  const slug = pickup ? 'pickup' : selectedZone?.slug
  const deliveryBlocked = !pickup && (!homeDeliveryAvailable || zoneClosed(delivery, selectedZone))
  const windows = deliveryBlocked ? [] : runs.filter(r => slug && r?.area === slug && r.id != null)
  const coordinatePickup = Boolean(pickup && quote?.coordinatePickup === true && quote.policy?.address && !windows.length)
  const run = coordinatePickup ? { pickup_point: quote.policy.address, window_label: 'Previa coordinación' }
    : windows.find(r => String(r.id) === runId)
  const net = checkoutAmounts(subtotal, 0, discount)?.total ?? 0
  const zoneThreshold = quote?.threshold == null ? null : Number(quote.threshold)
  const eligible = selectedZone?.free_enabled === true && Number.isFinite(zoneThreshold) && zoneThreshold >= 0
  const baseFee = selectedZone?.fee == null ? null : Number(selectedZone.fee)
  const needsQuote = !pickup && (!windows.length || !area || !Number.isFinite(baseFee) || baseFee < 0 ||
    (selectedZone?.free_enabled && !eligible))
  const deliveryFee = needsQuote ? null : pickup || (eligible && net >= zoneThreshold) ? 0 : baseFee
  const expected = checkoutAmounts(subtotal, deliveryFee, discount)
  return { homeDeliveryAvailable, selectedZone, area, windows, coordinatePickup, run, net, zoneThreshold, needsQuote,
    deliveryFee, expected, orderTotal: expected?.total ?? net }
}

export function checkoutLines(cart) {
  return cart.map(item => ({
    productId: item.id, quantity: item.quantity, price: Number(item.price),
    size: item.size || null, color: item.color || null
  }))
}

export function confirmedOrder(order, expected, method) {
  return Boolean(order && expected && orderNumberPattern.test(order.orderNumber) &&
    orderIdPattern.test(order.id) && order.paymentMethod === method &&
    Array.isArray(order.items) && order.items.length &&
    ['subtotal', 'deliveryFee', 'discount', 'total'].every(key => order[key] === expected[key]))
}
