// The calendar API returns local Curaçao minutes without a UTC offset.
export function setupTasks({ zones, runs }, now = Date.now()) {
  return zones.filter(zone => zone.is_active).flatMap(zone => {
    const name = ({ near: 'Zona cercana', far: 'Zona lejana' })[zone.slug] || zone.name
    const hasMap = zone.hasMap ?? (Array.isArray(zone.polygon) && zone.polygon.length >= 3)
    const scheduled = runs.filter(run => run.area === zone.slug)
    const hasSlot = scheduled.some(run => !run.closed &&
      !run.departed_at && run.available > 0 &&
      Date.parse(run.cutoff.replace(' ', 'T') + ':00-04:00') > now)
    if (hasMap && hasSlot) return []
    const message = !scheduled.length ? 'Sin fechas programadas' :
      scheduled.every(run => run.closed || run.departed_at) ? 'Rutas cerradas o en camino' :
      scheduled.every(run => run.closed || run.departed_at || run.available <= 0) ? 'Sin cupos libres' :
      'Ya pasó la hora de cierre'
    return [{ name, area: zone.slug, hasMap, hasSlot, ...(!hasSlot && {message}) }]
  })
}
