import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getGeneralQuestionUrl, getGeneralInquiryUrl, getCategoryHelpUrl, getAccountHelpUrl, getProductInquiryUrl, getCartOrderUrl, getCheckoutOrderUrl } from '../src/utils/whatsapp.js'
import { checkoutLines, confirmedOrder, fulfilmentQuote, cartSignature, checkoutAmounts, orderNumberPattern, selectedAddress, sentooLink, verifiedPaymentState } from '../src/utils/checkout.js'
import { deliveryMinimum, homeDeliveryOpen } from '../src/utils/deliveryAvailability.js'

test('checkout does not promise free delivery before a zone has been verified', () => {
  assert.equal(checkoutAmounts(15, null, 0), null)
  assert.deepEqual(checkoutAmounts(0.1 + 0.2, 0, 0.1), { subtotal: 0.3, deliveryFee: 0, discount: 0.1, total: 0.2 })
})

test('only bookable eligible zones contribute to advertised delivery savings', () => {
  const active = { slug: 'near', freeThreshold: 100, bookable: true }
  const paused = { slug: 'far', freeThreshold: 50, bookable: false }
  const flat = { slug: 'bandabou', freeThreshold: null, bookable: true }
  const data = { homeDeliveryAvailable: true, zones: [paused, flat, active] }
  assert.equal(deliveryMinimum(data), 100)
  assert.equal(deliveryMinimum({ ...data, homeDeliveryAvailable: false }), null)
  assert.equal(deliveryMinimum({ zones: [paused, flat] }), null)
  assert.equal(deliveryMinimum({ zones: [paused, { ...active, freeThreshold: -1 }] }), null)
  assert.equal(homeDeliveryOpen({ zones: [paused] }), false)
  assert.equal(homeDeliveryOpen({ zones: [paused, flat] }), true)
  const legacy = { freeShippingThreshold: 100, zones: [{ slug: 'near', freeThreshold: 100 }] }
  assert.equal(homeDeliveryOpen(legacy), true)
  assert.equal(deliveryMinimum(legacy), null)
})

test('an online delivery pause leaves coordinated and scheduled pickup available', () => {
  const quote = { homeDeliveryAvailable: false, coordinatePickup: true, policy: { address: 'Store' }, runs: [] }
  const input = { delivery: { homeDeliveryAvailable: false }, quote, pickup: true, subtotal: 80, discount: 10 }
  const coordinated = fulfilmentQuote(input)
  assert.equal(coordinated.homeDeliveryAvailable, false)
  assert.equal(coordinated.coordinatePickup, true)
  assert.equal(coordinated.run.pickup_point, 'Store')
  assert.deepEqual(coordinated.expected, { subtotal: 80, discount: 10, deliveryFee: 0, total: 70 })
  const scheduled = fulfilmentQuote({ ...input, runId: '4', quote: {
    ...quote, runs: [{ area: 'pickup', id: 4, pickup_point: 'Store' }]
  } })
  assert.equal(scheduled.run.id, 4)
  assert.equal(scheduled.coordinatePickup, false)
  assert.equal(scheduled.expected.deliveryFee, 0)
  assert.equal(fulfilmentQuote({ ...input, quote: { ...quote, coordinatePickup: false } }).run, undefined)
})

test('an outdated delivery slot cannot be ordered when the schedule, zone or quote closes', () => {
  const quote = { zone: { slug: 'near', name: 'Nearby', fee: 10, free_enabled: true },
    threshold: 100, runs: [{ id: 3, area: 'near' }], homeDeliveryAvailable: true }
  const input = { pickup: false, runId: '3', subtotal: 120, discount: 0, quote }
  assert.equal(fulfilmentQuote(input).expected.deliveryFee, 0)
  for (const change of [
    { delivery: { homeDeliveryAvailable: false } },
    { quote: { ...quote, homeDeliveryAvailable: false } },
    { quote: { ...quote, runs: [{ area: 'pickup', id: 3 }] } },
    { quote: { ...quote, zone: { ...quote.zone, bookable: false } } },
    { delivery: { zones: [{ slug: 'near', bookable: false }, { slug: 'far', bookable: true }] } }
  ]) {
    const state = fulfilmentQuote({ ...input, ...change })
    assert.equal(state.run, undefined)
    assert.equal(state.deliveryFee, null)
    assert.equal(state.expected, null)
  }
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

test('pickup, scheduled delivery and address-dependent fees match the server after a coupon', () => {
  const quote = {
    runs: [{ id: 11, area: 'near' }, { id: 12, area: 'far' }, { id: 13, area: 'pickup', pickup_point: 'Store' }],
    zone: { name: 'Zone A', slug: 'near', free_enabled: true, fee: '7.50' }, threshold: 100
  }
  const input = { quote, pickup: false, runId: '11', subtotal: 105, discount: 10 }
  const paid = fulfilmentQuote(input)
  assert.deepEqual(paid.expected, { subtotal: 105, deliveryFee: 7.5, discount: 10, total: 102.5 })
  assert.equal(paid.run.id, 11)
  assert.equal(fulfilmentQuote({ ...input, runId: '12' }).run, undefined)
  assert.equal(fulfilmentQuote({ ...input, discount: 5 }).deliveryFee, 0)
  assert.equal(fulfilmentQuote({ ...input, quote: { ...quote, threshold: null } }).expected, null)
  assert.equal(fulfilmentQuote({ ...input, quote: null }).expected, null)
  const pickup = fulfilmentQuote({ ...input, pickup: true, runId: '13' })
  assert.equal(pickup.run.pickup_point, 'Store')
  assert.equal(pickup.deliveryFee, 0)
  assert.equal(pickup.coordinatePickup, false)
  const manual = { policy: { address: 'Store' }, runs: [], coordinatePickup: true }
  assert.equal(fulfilmentQuote({ ...input, quote: manual, pickup: true }).coordinatePickup, true)
  assert.equal(fulfilmentQuote({ ...input, quote: manual }).coordinatePickup, false)
  assert.equal(fulfilmentQuote({ ...input, quote: { error: true }, pickup: true }).run, undefined)
})

test('checkout preserves priced variants and only accepts a verified order with the matching totals and payment method', () => {
  const items = checkoutLines([{ id: 8, size: '38 C', color: 'BEIGE', quantity: 1, price: '59.00' }])
  assert.deepEqual(items, [{ productId: 8, size: '38 C', color: 'BEIGE', quantity: 1, price: 59 }])
  const expected = checkoutAmounts(59, 5, 0)
  const order = { ...expected, items, paymentMethod: 'sentoo', orderNumber: 'UNI-261226-0001', id: '98b63d01-a45e-47b6-8171-d2c7d07d2051' }
  assert.equal(confirmedOrder(order, expected, 'sentoo'), true)
  for (const change of [{ total: 65 }, { deliveryFee: 6 }, { items: [] }, { id: null }, { paymentMethod: 'cod' }]) {
    assert.equal(confirmedOrder({ ...order, ...change }, expected, 'sentoo'), false)
  }
  assert.equal(checkoutAmounts(15, 5, 16), null)
})

test('a verified payment-return header allows a status-only response without trusting redirect parameters', () => {
  assert.equal(verifiedPaymentState({ paymentStatus: 'paid' }, { limited: true }), 'success')
  assert.equal(verifiedPaymentState({ attempt: 'success' }, { limited: true }), 'error')
  assert.equal(verifiedPaymentState({ orderNumber: 'bad', paymentStatus: 'paid' }, { limited: true }), 'error')
  assert.equal(verifiedPaymentState({ paymentStatus: 'cancelled' }, { limited: true }), 'closed')
  assert.equal(sentooLink('https://pay.sandbox.sentoo.io/p/T1'), 'https://pay.sandbox.sentoo.io/p/T1')
  assert.equal(sentooLink('https://invalid@pay.sentoo.io/p/T1'), null)
})

test('all WhatsApp links use the configured contact and never need a customer address in tracking state', () => {
  const chat = '+599 9 123 4567'
  const item = { name: 'Test', ref: 'REF 01234', quantity: 2, color: 'BEIGE', size: '36C', price: 99 }
  const order = { orderNumber: 'UNI-261226-0001', items: [item], ...checkoutAmounts(198, 0, 0) }
  for (const url of [getGeneralInquiryUrl(chat), getGeneralQuestionUrl(chat), getAccountHelpUrl(chat),
    getCategoryHelpUrl('cremas', chat), getProductInquiryUrl(item, chat), getCartOrderUrl([item], 198, chat),
    getCheckoutOrderUrl(order, chat)]) {
    assert.equal(new URL(url).pathname, '/59991234567')
    assert.doesNotMatch(new URL(url).searchParams.get('text'), /undefined/)
  }
})
