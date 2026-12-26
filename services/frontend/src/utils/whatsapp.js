import { BUSINESS } from '../config.js'

const WA_NUMBER = BUSINESS.whatsapp

function buildUrl(message) {
  return `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(message)}`
}

export function getGeneralInquiryUrl() {
  return buildUrl('Bon dia! Mi ta interesá pa sa mas di boso produktonan.')
}

function productLabel({ name, productName, ref, sku, productSku, size, color }) {
  const reference = String(ref || productSku || sku || '').replace(/^REF(?:ERENCE)?[ .:#-]*/i, '')
  return [
    name || productName,
    reference && 'REF: ' + reference,
    size && 'Tamaño: ' + size,
    color && 'Koló: ' + color
  ].filter(Boolean).join(' · ')
}

export function getProductInquiryUrl(item) {
  return buildUrl('Bon dia! Mi ta interesá den e produkto ' + productLabel(item) + ' x' + (item.quantity || 1))
}

export function getCartOrderUrl(items, total) {
  const itemsList = items.map(item => '- ' + productLabel(item) + ' x' + item.quantity).join('\n')
  return buildUrl(`Bon dia! Mi lo ke ordená:\n${itemsList}\n\nSubtotal: XCG ${total.toFixed(2)}`)
}

export function getCheckoutOrderUrl({ orderNumber, customer, address, items, subtotal, deliveryFee, discount, total, paymentMethod }) {
  const itemsList = items.map(item => `- ${productLabel(item)} x${item.quantity} = XCG ${(item.price * item.quantity).toFixed(2)}`).join('\n')
  return buildUrl(
    `Order Nobo ${orderNumber}\n\n` +
    (paymentMethod === 'bank_transfer' ? 'Por fabor, manda mi e datonan di banko pa hasi e transferensia.\n\n' : '') +
    `Kliente: ${customer}\n` +
    `Adres: ${address}\n\n` +
    `Produktonan:\n${itemsList}\n\n` +
    `Subtotal: XCG ${subtotal.toFixed(2)}\n` +
    `Entrega: XCG ${deliveryFee.toFixed(2)}\n` +
    (discount ? `Deskuento: -XCG ${discount.toFixed(2)}\n` : '') +
    `Total: XCG ${total.toFixed(2)}`
  )
}

export function getAccountHelpUrl() {
  return buildUrl('Bon dia! Mi mester yudansa ku mi kuenta.')
}

export function getGeneralQuestionUrl() {
  return buildUrl('Bon dia! Mi tin un pregunta.')
}

export function getCategoryHelpUrl(slug) {
  const categoryNames = {
    'perfume': 'pèrfùm',
    'cremas': 'krema',
    'bloqueador': 'protekshon solar',
    'desodorantes': 'desodorante',
    'limpieza-facial': 'produkto di limpiesa facial',
    'accesorios': 'aksesorio'
  }
  const name = categoryNames[slug] || 'produkto'
  return buildUrl(`Bon dia! Mi mester yudansa pa skohe un ${name}.`)
}
