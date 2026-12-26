import { BUSINESS } from '../config'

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
  const token = localStorage.getItem('token')
  return token ? { Authorization: 'Bearer ' + token } : {}
}

export async function paySentoo(orderId) {
  const res = await fetch('/api/payments/sentoo', {
    method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderId })
  })
  const data = await res.json()
  if (!res.ok || !data.paymentUrl) throw new Error(data.error || 'Payment unavailable')
  window.location.assign(data.paymentUrl)
}
