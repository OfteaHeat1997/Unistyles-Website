import { useState, useEffect, useRef } from 'react'

// Nominatim (OpenStreetMap) free geocoder, scoped to Curaçao (cw).
// Only send the address on an explicit search. Manual entry remains available.
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search'

async function searchNominatim(query, signal) {
  const params = new URLSearchParams({
    q: query,
    format: 'jsonv2',
    countrycodes: 'cw',
    addressdetails: '1',
    limit: '6'
  })
  const res = await fetch(`${NOMINATIM_URL}?${params}`, {
    headers: { 'Accept-Language': 'en,es,nl' },
    signal
  })
  if (!res.ok) throw new Error('Nominatim error')
  return res.json()
}

function buildLabel(item) {
  const a = item.address || {}
  const street = a.road || a.pedestrian || a.path || item.name || ''
  const num = a.house_number ? ` ${a.house_number}` : ''
  const area = a.suburb || a.neighbourhood || a.village || a.town || a.city || a.county || ''
  const head = (street + num).trim() || item.display_name.split(',')[0]
  return { head, area }
}

function AddressAutocomplete({ value, onChange, onPick, placeholder = 'Start typing your address…', required = false }) {
  const [open, setOpen] = useState(false)
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const abortRef = useRef(null)
  const lastSearch = useRef(0)
  const containerRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => {
    function onClick(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onClick)
    return () => {
      document.removeEventListener('mousedown', onClick)
      abortRef.current?.abort()
    }
  }, [])

  const handleInput = e => {
    abortRef.current?.abort()
    setOpen(false)
    setResults([])
    setError('')
    onChange(e.target.value)
  }

  const search = async () => {
    if (loading || value.trim().length < 3 || Date.now() - lastSearch.current < 1000) return
    lastSearch.current = Date.now()
    const ctrl = new AbortController()
    abortRef.current = ctrl
    setLoading(true)
    setError('')
    try {
      const data = await searchNominatim(value.trim(), ctrl.signal)
      if (!ctrl.signal.aborted) {
        setResults(data)
        setOpen(data.length > 0)
        if (!data.length) setError('No matches. You can enter the address manually.')
      }
    } catch (error) {
      if (!ctrl.signal.aborted) setError('Search unavailable. You can enter the address manually.')
    } finally { setLoading(false) }
  }

  const handlePick = (item) => {
    const { head, area } = buildLabel(item)
    setOpen(false)
    setResults([])
    onChange(head)
    onPick({
      street: head,
      area,
      lat: parseFloat(item.lat),
      lng: parseFloat(item.lon),
      displayName: item.display_name,
      raw: item
    })
  }

  return (
    <div ref={containerRef} style={{ position: 'relative' }}
      onKeyDown={event => {
        if (event.key === 'Escape' && (open || loading)) {
          event.preventDefault()
          abortRef.current?.abort()
          setOpen(false)
          setResults([])
          inputRef.current?.focus()
        }
      }}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false) }}>
      <input
        type="text"
        ref={inputRef}
        aria-label="Street address"
        maxLength={255}
        value={value}
        onChange={handleInput}
        onFocus={() => results.length > 0 && setOpen(true)}
        placeholder={placeholder}
        required={required}
        autoComplete="street-address"
        style={{ width: '100%', padding: '12px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }}
      />
      <button type="button" disabled={loading || value.trim().length < 3} aria-expanded={open} onClick={search}
        style={{ marginTop: 6, background: 'none', border: 0, textDecoration: 'underline', cursor: 'pointer' }}>
        {loading ? 'Searching…' : 'Find address with OpenStreetMap (optional)'}
      </button>
      {error && (
        <p role="status" style={{ fontSize: '12px', color: '#c0392b', marginTop: '4px' }}>{error}</p>
      )}
      {open && results.length > 0 && (
        <ul style={{
          position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 1000,
          background: 'white', border: '1px solid var(--border)', borderRadius: '6px',
          listStyle: 'none', margin: 0, padding: 0, maxHeight: '260px', overflowY: 'auto',
          boxShadow: '0 6px 20px rgba(0,0,0,0.12)'
        }}>
          {results.map(item => {
            const { head, area } = buildLabel(item)
            return (
              <li key={item.place_id}>
                <button
                  type="button"
                  onClick={() => handlePick(item)}
                  style={{
                    width: '100%', textAlign: 'left', background: 'transparent',
                    border: 'none', borderBottom: '1px solid var(--border-light)',
                    padding: '10px 14px', cursor: 'pointer', fontSize: '14px'
                  }}
                  onMouseOver={(e) => e.currentTarget.style.background = 'var(--cream-bg)'}
                  onMouseOut={(e) => e.currentTarget.style.background = 'transparent'}
                >
                  <div style={{ fontWeight: 600 }}>{head}</div>
                  <div style={{ fontSize: '12px', color: 'var(--dark-warmth)' }}>
                    {area ? `${area} · ` : ''}{item.display_name}
                  </div>
                </button>
              </li>
            )
          })}
          <li style={{ padding: '6px 14px', fontSize: '11px', color: 'var(--text-tertiary)', background: 'var(--cream-bg)' }}>
            Powered by{' '}
            <a href="https://nominatim.org/" target="_blank" rel="noopener noreferrer" style={{ color: 'inherit' }}>
              Nominatim / OpenStreetMap
            </a>
          </li>
        </ul>
      )}
    </div>
  )
}

export default AddressAutocomplete
