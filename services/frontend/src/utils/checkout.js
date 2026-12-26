export function cartSignature(items) {
  return JSON.stringify(items.map(({ id, size, color, quantity, price }) => [id, size || '', color || '', quantity, Number(price)]))
}

export function checkoutAmounts(subtotal, deliveryFee, discount) {
  if (deliveryFee == null) return null
  const amounts = [subtotal, deliveryFee, discount].map(n => Math.round(n * 100))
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

export function verifiedPaymentState(data) {
  if (!data || !orderNumberPattern.test(data.orderNumber)) return 'error'
  if (data.orderStatus === 'cancelled' || ['refunded', 'cancelled'].includes(data.paymentStatus)) return 'closed'
  if (data.paymentStatus === 'paid') return 'success'
  if (['failed', 'expired'].includes(data.paymentStatus)) return 'failed'
  if (data.paymentStatus === 'pending') return 'pending'
  return 'error'
}

export function sentooLink(value) {
  try {
    const url = new URL(value)
    return ['https://pay.sentoo.io', 'https://pay.sandbox.sentoo.io'].includes(url.origin) ? url.href : null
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
