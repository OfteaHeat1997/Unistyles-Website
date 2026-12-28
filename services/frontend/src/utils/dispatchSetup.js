// The calendar API returns local Curaçao minutes without a UTC offset.
export function setupTasks({ zones, runs }, now = Date.now()) {
  return zones.filter(zone => zone.is_active).flatMap(zone => {
    const name = ({ near: 'Zona cercana', far: 'Zona lejana' })[zone.slug] || zone.name
    const hasMap = Array.isArray(zone.polygon) && zone.polygon.length >= 3
    const hasSlot = runs.some(run => run.area === zone.slug && !run.closed &&
      !run.departed_at && run.available > 0 &&
      Date.parse(run.cutoff.replace(' ', 'T') + ':00-04:00') > now)
    if (hasMap && hasSlot) return []
    return [{ name, area: zone.slug, hasMap, hasSlot }]
  })
}
