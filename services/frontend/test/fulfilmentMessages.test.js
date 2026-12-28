import { test } from 'node:test'
import assert from 'node:assert/strict'
import { historyLabel, scheduleNote } from '../src/utils/fulfilmentMessages.js'

const states = { shipped: 'En camino', delivered: 'Entregado', prepared: 'Pedido preparado', rescheduled: 'Reprogramado' }
const pickup = { fulfilment: 'pickup', status: 'pending', deliveryDate: null }
const delivery = { fulfilment: 'delivery', status: 'confirmed', deliveryDate: '2027-01-08' }

test('a first pickup appointment is not a reschedule, including when a time is already set', () => {
  const note = scheduleNote(pickup)
  assert.match(note, /recogida/)
  assert.doesNotMatch(note, /nuevo|reprogram|contactaremos/)
  assert.equal(scheduleNote({ ...pickup, deliveryDate: '2027-01-08', appointment: '12:00' }), null)
  assert.equal(scheduleNote({ ...pickup, status: 'shipped' }), null)
})

test('pickup history distinguishes ready and collected from delivery statuses', () => {
  assert.equal(historyLabel('pickup', { status: 'shipped' }, states), 'Listo para recoger')
  assert.equal(historyLabel('pickup', { status: 'delivered' }, states), 'Recogido')
  assert.equal(historyLabel('pickup', { status: 'processing', stage: 'prepared' }, states), 'Pedido preparado')
  assert.equal(historyLabel('delivery', { status: 'shipped' }, states), 'En camino')
  assert.equal(historyLabel('delivery', { status: 'delivered' }, states), 'Entregado')
})

test('delivery notes preserve incidents and distinguish an open change from a new schedule', () => {
  assert.equal(scheduleNote(delivery), null)
  assert.match(scheduleNote({ ...delivery, deliveryDate: null }), /horario de entrega/)
  assert.match(scheduleNote({ ...delivery, deliveryDate: null, exception: 'address' }), /dirección/)
  for (const [order, mode] of [[pickup, 'recogida'], [delivery, 'entrega']]) {
    assert.match(scheduleNote({ ...order, exception: 'reschedule', deliveryDate: null }), new RegExp('nuevo horario de ' + mode))
    assert.match(scheduleNote({ ...order, exception: 'rescheduled' }), new RegExp('Cambió el horario de ' + mode))
  }
  assert.equal(historyLabel('pickup', { status: 'confirmed', stage: 'rescheduled' }, states), 'Recogida reprogramada')
  assert.equal(historyLabel('delivery', { status: 'confirmed', stage: 'rescheduled' }, states), 'Reprogramado')
})

test('closed orders do not ask for appointments', () => {
  assert.equal(scheduleNote(null), null)
  assert.equal(scheduleNote({ ...pickup, status: 'cancelled' }), null)
  assert.equal(scheduleNote({ ...delivery, status: 'delivered', exception: 'reschedule' }), null)
  assert.match(scheduleNote({ ...pickup, status: 'cancelled', exception: 'expired' }), /plazo para pagar/)
})
