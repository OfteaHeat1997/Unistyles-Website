import { lazy, Suspense, useState } from 'react'

const DeliveryMap = lazy(() => import('./DeliveryMap'))

export default function DestinationMap({ address, onPick, driver }) {
  const [open, setOpen] = useState(false)
  const pinned = address.lat && address.lng
  if (!onPick && !pinned) return null
  return <div style={{ marginBlock: 12 }}>
    <button className="btn-outline" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
      {open ? 'Close map' : onPick ? (pinned ? 'Check delivery pin' : 'Pin destination · Marcar ubicación') : 'Show destination on map'}
    </button>
    {open && <>
      {onPick && <p>Tap the delivery entrance. Your pin determines coverage and price.</p>}
      <Suspense fallback={<p>Loading map…</p>}>
        <DeliveryMap driver={driver} address={address} onPick={onPick} />
      </Suspense>
      {onPick && pinned && <button type="button" onClick={() => onPick(null, null)}>Remove pin</button>}
    </>}
  </div>
}
