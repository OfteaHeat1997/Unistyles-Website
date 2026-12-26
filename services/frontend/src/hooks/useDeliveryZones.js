import { useQuery } from '@tanstack/react-query'

const rate = value => Number.isFinite(value) && value >= 0
const validThreshold = value => value == null || rate(value)

async function fetchZones({ signal }) {
  const res = await fetch('/api/delivery/zones', { signal, cache: 'no-store' })
  if (!res.ok) throw new Error('Delivery rates are unavailable.')
  const catalog = await res.json()
  if (!Array.isArray(catalog?.zones) || !catalog.zones.length || !validThreshold(catalog.freeShippingThreshold) ||
    !catalog.zones.every(z => z?.name && rate(z.fee) && validThreshold(z.freeThreshold) &&
      Array.isArray(z.neighborhoods) && z.neighborhoods.length && z.neighborhoods.every(n => n?.name?.trim()))) {
    throw new Error('Delivery rates are incomplete.')
  }
  return catalog
}

export function useDeliveryZones() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['delivery', 'zones'],
    queryFn: fetchZones,
    staleTime: 60 * 1000,
    retry: 1
  })
  const { zones = [], freeShippingThreshold = null, sentooAvailable = false } = error ? {} : data || {}
  const allAreas = zones.flatMap(zone => zone.neighborhoods.map(n => ({ ...n, zone })))
  const findZoneByArea = area =>
    allAreas.find(n => n.name.toLowerCase() === area?.trim().toLowerCase())?.zone || null

  function calculateFee(area, subtotal) {
    const zone = findZoneByArea(area)
    if (!zone) return { zone: null, fee: null, qualifiesForFree: false, threshold: null }
    const threshold = zone.freeThreshold ?? freeShippingThreshold
    const qualifiesForFree = zone.fee === 0 || (threshold != null && Math.round(subtotal * 100) >= Math.round(threshold * 100))
    return { zone, fee: qualifiesForFree ? 0 : zone.fee, baseFee: zone.fee, qualifiesForFree, threshold }
  }

  return { zones, freeShippingThreshold, allAreas, findZoneByArea, calculateFee, isLoading, error, refetch, sentooAvailable }
}
