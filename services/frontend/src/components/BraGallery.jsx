import { useEffect, useRef, useState } from 'react'
import { coverColor, getBraViews } from '../utils/braGallery'
import ProductImage from './ProductImage'
import './BraGallery.css'

export default function BraGallery({ product, color }) {
  const [selected, setSelected] = useState(null)
  const [failed, setFailed] = useState([])
  const dialog = useRef(null)
  const touch = useRef(null)
  const views = getBraViews(product, color).filter(({ url }) => !failed.includes(url))
  const index = Math.max(0, views.findIndex(photo => photo.url === selected))
  const current = views[index]
  const multiple = views.length > 1

  useEffect(() => {
    if (!current) dialog.current?.close()
  }, [current?.url])

  function move(delta) {
    if (multiple) setSelected(views[(index + delta + views.length) % views.length].url)
  }

  function skip(url) {
    setFailed(previous => previous.includes(url) ? previous : [...previous, url])
  }

  function onKey(event) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      move(event.key === 'ArrowLeft' ? -1 : 1)
    }
  }

  const swipe = {
    onTouchStart(event) {
      touch.current = event.touches.length === 1 ? event.touches[0] : null
    },
    onTouchEnd(event) {
      if (!touch.current) return
      const dx = event.changedTouches[0].clientX - touch.current.clientX
      const dy = event.changedTouches[0].clientY - touch.current.clientY
      touch.current = null
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) move(dx < 0 ? 1 : -1)
    },
    onTouchCancel() { touch.current = null }
  }

  if (!current) return <>
    <ProductImage product={product} alt={product.name} className="bh-single" />
    {coverColor(product) && <p className="bh-count">Shown in {coverColor(product)} · Photo unavailable for this selection</p>}
  </>
  const alt = product.name + ' ' + product.ref + (multiple ? ' — ' + current.label : '')
  const caption = multiple ? current.label + ' · ' + (index + 1) + ' / ' + views.length : product.ref
  const picture = <img key={current.url} src={current.url} alt={alt} onError={() => skip(current.url)} />
  const arrows = multiple && <>
    <button className="bh-arrow bh-prev" type="button" aria-label="Previous photo" onClick={() => move(-1)}>‹</button>
    <button className="bh-arrow bh-next" type="button" aria-label="Next photo" onClick={() => move(1)}>›</button>
  </>
  const strip = multiple && <div className="bh-strip" role="group" aria-label="Product views">
    {views.map(({ url, label }) => <button key={url} type="button" aria-pressed={url === current.url}
      onClick={() => setSelected(url)}>
      <img src={url} alt="" onError={() => skip(url)} />
      <span>{label}</span>
    </button>)}
  </div>

  return <section className="bh-gallery" aria-label="Product photos" onKeyDown={onKey}>
    <div className="bh-frame" {...swipe}>
      <button className="bh-open" type="button" aria-label={'Enlarge ' + alt}
        onClick={() => dialog.current.showModal()}>
        {picture}
        <span className="bh-expand" aria-hidden="true">⤢</span>
      </button>
      {arrows}
    </div>
    {multiple && <div className="bh-count" aria-live="polite">{caption}</div>}
    {strip}
    <dialog ref={dialog} className="bh-dialog" aria-label={product.name + ' ' + product.ref}
      onClick={event => { if (event.target === event.currentTarget) dialog.current.close() }}>
      <div className="bh-viewer">
        <div className="bh-heading"><span aria-live="polite">{caption}</span>
          <button type="button" aria-label="Close photos" onClick={() => dialog.current.close()}>×</button>
        </div>
        <div className="bh-frame" {...swipe}>{picture}{arrows}</div>
        {strip}
      </div>
    </dialog>
  </section>
}
