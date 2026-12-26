import { useState, useMemo } from 'react'
import { MapContainer, TileLayer, Polygon, CircleMarker, Tooltip, Popup, useMap } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import {
  CURACAO_ZONES,
  CURACAO_CENTER,
  CURACAO_BOUNDS,
  findZoneByPoint
} from '../data/curacaoZones'

function FlyToButton({ position }) {
  const map = useMap()
  if (!position) return null
  return (
    <button
      type="button"
      onClick={() => map.flyTo(position, 14, { duration: 1.2 })}
      style={{
        position: 'absolute', top: '12px', right: '12px', zIndex: 500,
        background: 'white', border: '1px solid #ccc', borderRadius: '6px',
        padding: '6px 10px', fontSize: '12px', cursor: 'pointer',
        boxShadow: '0 2px 6px rgba(0,0,0,0.15)'
      }}
    >
      <i className="fas fa-crosshairs" style={{ marginRight: '5px' }}></i>
      Center on me
    </button>
  )
}

function DeliveryMap({ height = 400, zones, onZoneDetected }) {
  const [userPos, setUserPos] = useState(null)
  const [detectedSlug, setDetectedSlug] = useState(null)
  const detectedZone = zones.find(zone => zone.slug === detectedSlug)
  const [geoStatus, setGeoStatus] = useState('idle') // idle | locating | error | ok | outside

  const polygons = useMemo(() => {
    const items = []
    // The local file supplies approximate boundaries only. Checkout and
    // this page share the same rates, labels and thresholds from the API.
    for (const boundary of CURACAO_ZONES) {
      const current = zones.find(candidate => candidate.slug === boundary.slug)
      if (!current) continue
      const zone = { ...current, polygon: boundary.polygon, multiPolygon: boundary.multiPolygon }
      if (zone.polygon) items.push({ zone, ring: zone.polygon })
      if (zone.multiPolygon) {
        zone.multiPolygon.forEach((ring, i) =>
          items.push({ zone, ring, partKey: `${zone.id}-${i}` })
        )
      }
    }
    return items
  }, [zones])

  const detectMyZone = () => {
    setUserPos(null)
    setDetectedSlug(null)
    if (!navigator.geolocation || !window.isSecureContext) {
      setGeoStatus('error')
      return
    }
    setGeoStatus('locating')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const point = [pos.coords.latitude, pos.coords.longitude]
        setUserPos(point)
        const boundary = findZoneByPoint(point)
        const zone = boundary && zones.find(item => item.slug === boundary.slug)
        setDetectedSlug(zone?.slug || null)
        setGeoStatus(zone ? 'ok' : 'outside')
        if (zone && onZoneDetected) onZoneDetected(zone, point)
      },
      ({ code }) => setGeoStatus(code === 1 ? 'denied' : code === 3 ? 'timeout' : 'error'),
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  if (!polygons.length) return <p>Map boundaries are unavailable. Check your neighbourhood in the list below.</p>

  return (
    <div style={{ position: 'relative', isolation: 'isolate' }}>
      <div style={{
        height,
        borderRadius: '12px', overflow: 'hidden',
        border: '2px solid var(--border-light)',
        boxShadow: '0 4px 20px rgba(0,0,0,0.08)',
        position: 'relative'
      }}>
        <MapContainer
          center={CURACAO_CENTER}
          zoom={11}
          maxBounds={CURACAO_BOUNDS}
          maxBoundsViscosity={0.5}
          style={{ width: '100%', height: '100%' }}
          scrollWheelZoom={false}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          {polygons.map(({ zone, ring, partKey }) => (
            <Polygon
              key={partKey || zone.id}
              positions={ring}
              pathOptions={{
                color: zone.color,
                fillColor: zone.color,
                fillOpacity: 0.25,
                weight: 2
              }}
            >
              <Tooltip sticky>
                <strong>{zone.name}</strong><br />
                {Number(zone.fee) === 0 ? 'FREE' : `XCG ${zone.fee}`} · {zone.estimatedDays}<br />
                {zone.freeThreshold != null && Number(zone.fee) > 0 && (
                  <span style={{ color: '#666' }}>Free from XCG {zone.freeThreshold}</span>
                )}
              </Tooltip>
            </Polygon>
          ))}

          {userPos && (
            <CircleMarker
              center={userPos}
              radius={9}
              pathOptions={{ color: '#1a73e8', fillColor: '#1a73e8', fillOpacity: 0.9, weight: 3 }}
            >
              <Popup>
                <strong>You are here</strong>
                {detectedZone ? (
                  <>
                    <br />Zone: <strong>{detectedZone.name}</strong>
                    <br />Fee: <strong>{Number(detectedZone.fee) === 0 ? 'FREE' : `XCG ${detectedZone.fee}`}</strong>
                  </>
                ) : (
                  <><br />Outside known delivery zones</>
                )}
              </Popup>
            </CircleMarker>
          )}

          <FlyToButton position={userPos} />
        </MapContainer>
      </div>

      <p style={{ fontSize: '13px', marginTop: '10px' }}>
        Boundaries are approximate. Use your location or check the list below without sharing it.
      </p>
      <div aria-live="polite" style={{ display: 'flex', gap: '12px', alignItems: 'center', marginTop: '12px', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={detectMyZone}
          disabled={geoStatus === 'locating'}
          style={{
            background: '#1a1a1a', color: 'white', border: 'none',
            padding: '10px 18px', borderRadius: '6px', cursor: 'pointer',
            fontSize: '14px', fontWeight: 600,
            opacity: geoStatus === 'locating' ? 0.6 : 1
          }}
        >
          <i className="fas fa-location-arrow" style={{ marginRight: '6px' }}></i>
          {geoStatus === 'locating' ? 'Locating…' : 'Detect my zone'}
        </button>

        {geoStatus === 'ok' && detectedZone && (
          <span style={{ fontSize: '14px' }}>
            <i className="fas fa-check-circle" style={{ color: detectedZone.color, marginRight: '5px' }}></i>
            Estimated zone · <strong>{detectedZone.name}</strong> · base fee{' '}
            <strong>{Number(detectedZone.fee) === 0 ? 'FREE' : `XCG ${detectedZone.fee}`}</strong>
          </span>
        )}
        {geoStatus === 'outside' && (
          <span style={{ fontSize: '14px', color: '#c0392b' }}>
            <i className="fas fa-exclamation-circle" style={{ marginRight: '5px' }}></i>
            We couldn’t match this location to a zone. Check your area in the list or contact us.
          </span>
        )}
        {geoStatus === 'denied' && <span>Location access is blocked. Check the list below or allow location in your browser and retry.</span>}
        {geoStatus === 'timeout' && <span>Location took too long. Try again or check your area below.</span>}
        {geoStatus === 'error' && (
          <span style={{ fontSize: '14px', color: '#c0392b' }}>
            <i className="fas fa-exclamation-triangle" style={{ marginRight: '5px' }}></i>
            Location is unavailable. Check your area below or contact us.
          </span>
        )}
      </div>
    </div>
  )
}

export default DeliveryMap
