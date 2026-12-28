// Older APIs omit both flags. Keep the checkout open for a live quote in that
// case, but only advertise free delivery for a zone with a confirmed opening.
export function homeDeliveryOpen({ homeDeliveryAvailable, zones = [] } = {}, quote) {
  return homeDeliveryAvailable !== false && quote?.homeDeliveryAvailable !== false &&
    !(zones.length && zones.every(zone => zone.bookable === false))
}

export function deliveryMinimum(data) {
  if (!data || !homeDeliveryOpen(data)) return null
  const amounts = data.zones
    .filter(zone => zone.bookable === true && Number.isFinite(zone.freeThreshold) && zone.freeThreshold >= 0)
    .map(zone => zone.freeThreshold)
  return amounts.length ? Math.min(...amounts) : null
}

export function zoneClosed(data, zone) {
  return zone?.bookable === false || Boolean(zone?.slug && data?.zones?.some(
    item => item.slug === zone.slug && item.bookable === false
  ))
}
