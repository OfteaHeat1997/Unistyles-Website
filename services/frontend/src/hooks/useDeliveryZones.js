import { useQuery } from '@tanstack/react-query'

const FALLBACK = { freeShippingThreshold: 100, zones: [] }

async function fetchZones() {
  const res = await fetch('/api/delivery/zones')
  if (!res.ok) {
    throw new Error(`Delivery zones fetch failed: ${res.status}`)
  }
  return res.json()
}

export function useDeliveryZones() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['delivery', 'zones'],
    queryFn: fetchZones,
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
    freeShippingThreshold: payload.freeShippingThreshold,
    allAreas,
    findZoneByArea,
    calculateFee,
    isLoading,
    error
  }
}

export function FreeMinimum() {
  const {freeShippingThreshold}=useDeliveryZones()
  return freeShippingThreshold
}
