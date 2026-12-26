import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getProductInquiryUrl, getCartOrderUrl, getCheckoutOrderUrl } from '../src/utils/whatsapp.js'
import { cartSignature, checkoutAmounts, orderNumberPattern, selectedAddress, sentooLink, verifiedPaymentState } from '../src/utils/checkout.js'

test('checkout does not promise free delivery before a zone has been verified', () => {
  assert.equal(checkoutAmounts(15, null, 0), null)
  assert.deepEqual(checkoutAmounts(0.1 + 0.2, 0, 0.1), { subtotal: 0.3, deliveryFee: 0, discount: 0.1, total: 0.2 })
})

test('autocomplete never substitutes the first neighborhood or a previous match', () => {
  const areas = [{ name: 'Test A' }, { name: 'Test B' }]
  assert.equal(selectedAddress({ area: 'unmatched' }, areas).area, '')
  assert.equal(selectedAddress({ area: ' Test B ' }, areas).area, 'Test B')
})

test('different stock lines and changed amounts invalidate previous quotes', () => {
  const item = { id: 8, color: 'BEIGE', size: '36C', quantity: 1, price: '59.00' }
  for (const change of [{ quantity: 2 }, { size: '38C' }, { color: 'OTHER' }, { price: 60 }]) {
    assert.notEqual(cartSignature([item]), cartSignature([{ ...item, ...change }]))
  }
})

test('WhatsApp messages include quantity and variant without duplicating REF or sending anything', () => {
  const item = { name: 'Test', ref: 'REF 01234', quantity: 2, color: 'BEIGE', size: '36C', price: 99 }
  const order = {
    orderNumber: 'UNI-261226-0001', customer: 'Test', address: 'Area A', paymentMethod: 'bank_transfer',
    items: [item], subtotal: 198, deliveryFee: 5, discount: 10, total: 193
  }
  for (const url of [getProductInquiryUrl(item), getCartOrderUrl([item], 198), getCheckoutOrderUrl(order)]) {
    const message = new URL(url).searchParams.get('text')
    assert.match(message, /REF: 01234.*36C.*BEIGE.*x2/)
    assert.doesNotMatch(message, /REF: REF/)
  }
  const text = new URL(getCheckoutOrderUrl(order)).searchParams.get('text')
  assert.match(text, /banko/)
  assert.match(text, /-XCG 10.00/)
  assert.match(text, /Total: XCG 193.00/)
})

test('payment success requires verified paid status and a valid order reference', () => {
  const orderNumber = 'UNI-261226-0001'
  assert.equal(orderNumberPattern.test('UNI-12345678'), false)
  assert.equal(verifiedPaymentState({ orderNumber, attempt: 'success', paymentStatus: 'pending', sentooStatus: 'success' }), 'pending')
  assert.equal(verifiedPaymentState({ orderNumber, paymentStatus: 'paid', orderStatus: 'cancelled' }), 'closed')
  assert.equal(verifiedPaymentState({ orderNumber, paymentStatus: 'paid' }), 'success')
  assert.equal(verifiedPaymentState({ paymentStatus: 'paid' }), 'error')
  assert.equal(verifiedPaymentState(null), 'error')
  assert.equal(sentooLink('https://pay.sentoo.io/p/T1'), 'https://pay.sentoo.io/p/T1')
  assert.equal(sentooLink('https://example.invalid/pay'), null)
})
