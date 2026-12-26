import { BUSINESS } from '../config.js'

const WA_NUMBER = BUSINESS.whatsapp

function buildUrl(message, chat) {
  const digits = String(chat || '').replace(/\D/g, '')
  const number = digits.length === 7 ? '5999' + digits : /^\d{10,15}$/.test(digits) ? digits : WA_NUMBER.replace(/\D/g, '')
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`
}

export function getGeneralInquiryUrl(chat) {
  return buildUrl('Bon dia! Mi ta interesá pa sa mas di boso produktonan.', chat)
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

export function getProductInquiryUrl(item, chat) {
  return buildUrl('Bon dia! Mi ta interesá den e produkto ' + productLabel(item) + ' x' + (item.quantity || 1), chat)
}

export function getCartOrderUrl(items, total, chat) {
  const itemsList = items.map(item => '- ' + productLabel(item) + ' x' + item.quantity).join('\n')
  return buildUrl(`Bon dia! Mi lo ke ordená:\n${itemsList}\n\nSubtotal: XCG ${total.toFixed(2)}`, chat)
}

export function getCheckoutOrderUrl({ chat, orderNumber, customer, address, items, subtotal, deliveryFee, discount, total, paymentMethod }, contact = chat) {
  const itemsList = items.map(item => `- ${productLabel(item)} x${item.quantity} = XCG ${(item.price * item.quantity).toFixed(2)}`).join('\n')
  return buildUrl(
    `Order Nobo ${orderNumber}\n\n` +
    (paymentMethod === 'bank_transfer' ? 'Por fabor, manda mi e datonan di banko pa hasi e transferensia.\n\n' : '') +
    (customer ? `Kliente: ${customer}\n` : '') +
    (address ? `Adres: ${address}\n\n` : '') +
    `Produktonan:\n${itemsList}\n\n` +
    `Subtotal: XCG ${subtotal.toFixed(2)}\n` +
    `Entrega: XCG ${deliveryFee.toFixed(2)}\n` +
    (discount ? `Deskuento: -XCG ${discount.toFixed(2)}\n` : '') +
    `Total: XCG ${total.toFixed(2)}`, contact
  )
}

export function getAccountHelpUrl(chat) {
  return buildUrl('Bon dia! Mi mester yudansa ku mi kuenta.', chat)
}

export function getGeneralQuestionUrl(chat) {
  return buildUrl('Bon dia! Mi tin un pregunta.', chat)
}

export function getCategoryHelpUrl(slug, chat) {
  const categoryNames = {
    'perfume': 'pèrfùm',
    'cremas': 'krema',
    'bloqueador': 'protekshon solar',
    'desodorantes': 'desodorante',
    'limpieza-facial': 'produkto di limpiesa facial',
    'accesorios': 'aksesorio'
  }
  const name = categoryNames[slug] || 'produkto'
  return buildUrl(`Bon dia! Mi mester yudansa pa skohe un ${name}.`, chat)
}
