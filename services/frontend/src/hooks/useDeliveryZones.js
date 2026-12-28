import { useQuery } from '@tanstack/react-query'
import { deliveryMinimum, homeDeliveryOpen } from '../utils/deliveryAvailability.js'

const FALLBACK = { freeShippingThreshold: null, zones: [] }

async function fetchZones() {
  const res = await fetch('/api/delivery/zones', { cache: 'no-store' })
  if (!res.ok) {
    throw new Error(`Delivery zones fetch failed: ${res.status}`)
  }
  const data = await res.json()
  if (!Array.isArray(data?.zones) || data.zones.some(zone =>
    !zone?.name || zone.fee == null || !Number.isFinite(Number(zone.fee)) || Number(zone.fee) < 0
  )) throw new Error('Invalid delivery information')
  return {
    ...data,
    zones: data.zones.map(zone => ({
      ...zone, fee: Number(zone.fee),
      neighborhoods: Array.isArray(zone.neighborhoods) ? zone.neighborhoods : []
    }))
  }
}

export function useDeliveryZones({ verifyOnMount = false } = {}) {
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['delivery', 'zones'],
    queryFn: fetchZones,
    refetchOnMount: verifyOnMount ? 'always' : true,
    staleTime: 10 * 60 * 1000,
    retry: 1
  })

  const payload = data || FALLBACK

  const findZoneByArea = (area) => {
    if (!area) return null
    const lower = area.toLowerCase()
    return payload.zones.find(z =>
      z.neighborhoods?.some(n => (n.name || '').toLowerCase() === lower)
    ) || null
  }

  const calculateFee = (area, subtotal) => {
    const zone = findZoneByArea(area)
    if (!zone) {
      return { zone: null, fee: null, qualifiesForFree: false, threshold: payload.freeShippingThreshold }
    }
    const threshold = zone.freeThreshold ?? payload.freeShippingThreshold
    const qualifiesForFree = zone.freeThreshold!=null && subtotal >= threshold
    return {
      zone,
      fee: qualifiesForFree ? 0 : zone.fee,
      baseFee: zone.fee,
      qualifiesForFree,
      threshold
    }
  }

  const allAreas = (payload.zones || []).flatMap(z =>
    (z.neighborhoods || []).map(n => ({ ...n, zone: z }))
  )

  return {
    policy: payload.policy,
    zones: payload.zones,
    homeDeliveryAvailable: homeDeliveryOpen(payload),
    deliveryMinimum: error ? null : deliveryMinimum(payload),
    freeShippingThreshold: payload.freeShippingThreshold,
    allAreas,
    findZoneByArea,
    calculateFee,
    isLoading,
    isFetching,
    available: Boolean(data) && !error,
    refetch,
    error
  }
}

export function FreeMinimum() {
  const {freeShippingThreshold}=useDeliveryZones()
  return freeShippingThreshold ?? '—'
}
