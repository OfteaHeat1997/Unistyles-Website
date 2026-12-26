import { BUSINESS } from '../config.js'
import { getToken } from './session.js'
import { sentooLink, orderIdPattern } from './checkout.js'

export function mapLink(address, directions = false) {
  const { lat, lng, street, area } = address
  const point = lat && lng ? [lat, lng].join(',') : [street, area, 'Curaçao'].join(', ')
  return 'https://www.google.com/maps/' +
    (directions ? 'dir/?api=1&destination=' : 'search/?api=1&query=') + encodeURIComponent(point)
}

export function whatsapp(message, phone = BUSINESS.whatsapp) {
  const digits = phone.replace(/\D/g, '')
  return 'https://wa.me/' + (digits.length === 7 ? '5999' : '') + digits + '?text=' + encodeURIComponent(message)
}

export function authHeaders() {
  const token = getToken()
  return token ? { Authorization: 'Bearer ' + token } : {}
}

export async function paySentoo(orderId) {
  if (!orderIdPattern.test(orderId)) throw new Error('Invalid order. Open your private order link.')
  const res = await fetch('/api/payments/sentoo', {
    method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderId })
  })
  const data = await res.json()
  const url = sentooLink(data?.paymentUrl)
  if (!res.ok || !url) throw new Error(data?.error || 'Payment unavailable. Retry from this order.')
  window.location.assign(url)
}
