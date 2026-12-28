// The API uses the same order statuses for pickup and delivery.
export function historyLabel(fulfilment, event, states) {
  const stage = event.stage || event.status
  if (fulfilment === 'pickup') {
    if (stage === 'shipped') return 'Listo para recoger'
    if (stage === 'delivered') return 'Recogido'
    if (stage === 'rescheduled') return 'Recogida reprogramada'
  }
  return states[stage] || states[event.status]
}

export function scheduleNote(order) {
  if (!order) return null
  if (order.exception === 'expired') return 'Terminó el plazo para pagar.'
  if (['delivered', 'cancelled'].includes(order.status)) return null
  const pickup = order.fulfilment === 'pickup'
  if (order.exception === 'reschedule') {
    return pickup ? 'Acuerda un nuevo horario de recogida con la tienda.'
      : 'Acuerda un nuevo horario de entrega con la tienda.'
  }
  if (order.exception === 'rescheduled') {
    return pickup ? 'Cambió el horario de recogida.' : 'Cambió el horario de entrega.'
  }
  if (pickup) {
    if (order.deliveryDate || order.status === 'shipped') return null
    return 'Contacta a la tienda para acordar el día y la hora de recogida.'
  }
  const incident = {
    absent: 'No encontramos a nadie para recibir.',
    address: 'Necesitamos confirmar tu dirección.',
    unsafe: 'Revisaremos la entrega contigo.'
  }[order.exception]
  return incident || (order.deliveryDate ? null : 'Contacta a la tienda para confirmar el horario de entrega.')
}
