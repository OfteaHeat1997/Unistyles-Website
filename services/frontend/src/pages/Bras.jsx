import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import ProductImage from '../components/ProductImage'
import { useProductsByCategory } from '../hooks/useProducts'
import { BRA_STYLES } from '../data/braStyles'
import { SIZE_CHARTS } from '../config'
import { getGeneralQuestionUrl } from '../utils/whatsapp'
import {
  FILTER_KEYS, PRICE_RANGES, availableColours, availableSizes,
  countOption, filterBras, sortBras, toBra
} from '../utils/braFilters'
import '../styles/bras.css'

const WISHLIST_KEY = 'unistyles_wishlist'

function readWishlist() {
  try { return JSON.parse(localStorage.getItem(WISHLIST_KEY) || '[]') } catch { return [] }
}

function swatchStyle({ hex, print }) {
  return print
    ? { background: `repeating-linear-gradient(45deg, ${hex} 0 4px, #fff 4px 6px)` }
    : { background: hex }
}

// Native <dialog>: focus trap, Escape and page inertness come from the browser
function Dialog({ open, onClose, label, className, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
    document.body.style.overflow = open ? 'hidden' : ''
    return () => { document.body.style.overflow = '' }
  }, [open])
  return (
    <dialog ref={ref} className={className} aria-label={label}
      onCancel={e => { e.preventDefault(); onClose() }}
      // `close` fires late: ignore it if the dialog was already opened again
      onClose={() => !ref.current?.open && onClose()}
      onClick={e => e.target === ref.current && onClose()}>
      {open && <div className="bras-dialog-body">{children}</div>}
    </dialog>
  )
}

function BraCard({ bra, wished, onToggleWish }) {
  const { product, sizes, colours, title, styleText, ref } = bra
  const [noPhoto, setNoPhoto] = useState(false)
  const onSale = product.compareAtPrice > product.price
  return (
    <li className="bra-card">
      <Link to={`/product/${product.id}`} className="bra-card-link">
        <div className="bra-card-photo">
          {noPhoto
            ? <span className="bra-card-no-photo">Photo coming soon</span>
            // The shared placeholder is a photo of panties: never show it as a bra
            : <ProductImage product={product} alt={`${title} ${ref}`} loading="lazy"
                onLoad={e => e.currentTarget.src.endsWith('/placeholder.jpg') && setNoPhoto(true)} />}
          {product.inStock === false && <span className="bra-card-badge">Out of stock</span>}
        </div>
        {colours.length > 0 && (
          <div className="bra-card-colours" role="img" aria-label={`Colours: ${colours.map(c => c.name).join(', ')}`}>
            {colours.map(c => <span key={c.name} title={c.name} style={swatchStyle(c)} />)}
          </div>
        )}
        <h3>{title}</h3>
        <p className="bra-card-meta">{styleText && <>{styleText}<br /></>}Ref. {ref}</p>
        <p className="bra-card-price">
          XCG {product.price}
          {onSale && <s>XCG {product.compareAtPrice}</s>}
        </p>
        <p className="bra-card-sizes">{sizes.length ? sizes.join(' · ') : 'Ask us about sizes'}</p>
      </Link>
      <button type="button" className="bra-card-wish" aria-pressed={wished}
        aria-label={`Save ${title} ${ref} to wishlist`} onClick={() => onToggleWish(product.id)}>
        <i className={`${wished ? 'fas' : 'far'} fa-heart`} aria-hidden="true"></i>
      </button>
    </li>
  )
}

function Bras() {
  const [params, setParams] = useSearchParams()
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)
  const [wishlist, setWishlist] = useState(readWishlist)
  const resultsRef = useRef(null)
  const { data, isLoading, isError, refetch } = useProductsByCategory('bras')

  useEffect(() => {
    const previous = document.title
    document.title = 'Bras | UNISTYLES Curaçao'
    return () => { document.title = previous }
  }, [])

  // Filters live in the URL, so Back, refresh and shared links keep them
  const filters = useMemo(() => Object.fromEntries(
    FILTER_KEYS.map(key => [key, (params.get(key) || '').split(',').filter(Boolean)])
  ), [params])
  const sort = params.get('sort') || 'featured'

  const bras = useMemo(() => (data?.products || []).map(toBra), [data])
  const results = useMemo(() => sortBras(filterBras(bras, filters), sort), [bras, filters, sort])
  const sizes = useMemo(() => availableSizes(bras), [bras])
  const colours = useMemo(() => availableColours(bras), [bras])

  // One photo per style, avoiding the same bra twice when possible
  const styles = useMemo(() => {
    const used = new Set()
    return BRA_STYLES.flatMap(style => {
      const matches = bras.filter(b => b.styles.includes(style.id))
      if (!matches.length) return []
      const cover = matches.find(b => !used.has(b.product.id)) || matches[0]
      used.add(cover.product.id)
      return [{ ...style, cover: cover.product }]
    })
  }, [bras])

  const update = (change) => setParams(prev => {
    const next = new URLSearchParams(prev)
    change(next)
    return next
  }, { replace: true, preventScrollReset: true })

  const toggle = (key, value) => update(next => {
    const values = filters[key].includes(value)
      ? filters[key].filter(v => v !== value)
      : [...filters[key], value]
    if (values.length) next.set(key, values.join(','))
    else next.delete(key)
  })

  const clearAll = () => update(next => FILTER_KEYS.forEach(key => next.delete(key)))

  const toggleWish = (id) => {
    const current = readWishlist()
    const next = current.includes(id) ? current.filter(v => v !== id) : [...current, id]
    localStorage.setItem(WISHLIST_KEY, JSON.stringify(next))
    setWishlist(next)
  }

  const labelOf = (key, value) => {
    if (key === 'style') return BRA_STYLES.find(s => s.id === value)?.label || value
    if (key === 'price') return PRICE_RANGES.find(r => r.id === value)?.label || value
    return value
  }
  const applied = FILTER_KEYS.flatMap(key => filters[key].map(value => ({ key, value })))
  const countText = `${results.length} ${results.length === 1 ? 'bra' : 'bras'}`

  // Options that would lead to zero results are disabled, never a dead end
  const optionProps = (key, value) => {
    const selected = filters[key].includes(value)
    return {
      type: 'button',
      'aria-pressed': selected,
      disabled: !selected && countOption(bras, filters, key, value) === 0,
      onClick: () => toggle(key, value)
    }
  }

  const sizeButtons = (list) => list.map(size => (
    <button key={size} className="bras-size" {...optionProps('size', size)}>{size}</button>
  ))

  const sizeGroups = (
    <>
      {sizes.band.length > 0 && (
        <div role="group" aria-label="Band and cup">
          <h3 className="bras-label">Band + cup</h3>
          <div className="bras-size-row">{sizeButtons(sizes.band)}</div>
        </div>
      )}
      {sizes.letter.length > 0 && (
        <div role="group" aria-label="Letter size">
          <h3 className="bras-label">Letter size</h3>
          <div className="bras-size-row">{sizeButtons(sizes.letter)}</div>
        </div>
      )}
    </>
  )

  return (
    <div className="bras-page">
      <nav className="bras-breadcrumb" aria-label="Breadcrumb">
        <Link to="/">Home</Link> / <span>Lingerie</span> / <span aria-current="page">Bras</span>
      </nav>
      <h1>Bras</h1>

      {isLoading && <p className="bras-state" role="status">Loading bras…</p>}

      {isError && (
        <div className="bras-state" role="alert">
          <p>We could not load the bras.</p>
          <button type="button" className="bras-btn" onClick={() => refetch()}>Try again</button>
        </div>
      )}

      {data && (
        <>
          <section className="bras-sizes" aria-labelledby="bras-size-title">
            <div className="bras-sizes-head">
              <h2 id="bras-size-title">Your size</h2>
              <div>
                <button type="button" className="bras-link" onClick={() => setGuideOpen(true)}>Size guide</button>
                <a className="bras-link" href={getGeneralQuestionUrl()} target="_blank" rel="noopener noreferrer">Ask on WhatsApp</a>
              </div>
            </div>
            <div className="bras-size-groups">{sizeGroups}</div>
          </section>

          {styles.length > 0 && (
            <section aria-labelledby="bras-style-title">
              <h2 id="bras-style-title" className="bras-style-title">Shop by style</h2>
              <div className="bras-styles">
                {styles.map(style => (
                  <button key={style.id} className="bras-style" {...optionProps('style', style.id)}>
                    <span className="bras-style-photo"><ProductImage product={style.cover} alt="" /></span>
                    {style.label}
                  </button>
                ))}
              </div>
            </section>
          )}

          <div className="bras-toolbar" ref={resultsRef}>
            <button type="button" className="bras-btn bras-filter-btn" onClick={() => setFiltersOpen(true)}>
              <i className="fas fa-sliders-h" aria-hidden="true"></i> Filters{applied.length > 0 && ` (${applied.length})`}
            </button>
            <p role="status">{countText}</p>
            <label>
              <span>Sort by</span>
              <select value={sort} onChange={e => update(next => {
                if (e.target.value === 'featured') next.delete('sort')
                else next.set('sort', e.target.value)
              })}>
                <option value="featured">Featured</option>
                <option value="price-low">Price: low to high</option>
                <option value="price-high">Price: high to low</option>
              </select>
            </label>
          </div>

          {applied.length > 0 && (
            <div className="bras-applied">
              {applied.map(({ key, value }) => (
                <button type="button" key={`${key}-${value}`} onClick={() => toggle(key, value)}
                  aria-label={`Remove filter ${labelOf(key, value)}`}>
                  {labelOf(key, value)} <span aria-hidden="true">×</span>
                </button>
              ))}
              <button type="button" className="bras-link" onClick={clearAll}>Clear all</button>
            </div>
          )}

          {results.length > 0 ? (
            <ul className="bras-grid">
              {results.map(bra => (
                <BraCard key={bra.product.id} bra={bra}
                  wished={wishlist.includes(bra.product.id)} onToggleWish={toggleWish} />
              ))}
            </ul>
          ) : (
            <div className="bras-state">
              <p>{bras.length ? 'No bras match these filters.' : 'There are no bras to show right now.'}</p>
              {applied.length > 0 && <button type="button" className="bras-btn" onClick={clearAll}>Clear all filters</button>}
            </div>
          )}

          <div className="bras-bottom-bar">
            <button type="button" className="bras-btn" onClick={() => setFiltersOpen(true)}>
              Filters{applied.length > 0 && ` (${applied.length})`}
            </button>
            <button type="button" className="bras-btn bras-btn-dark"
              onClick={() => resultsRef.current?.scrollIntoView({ behavior: 'smooth' })}>
              Show {countText}
            </button>
          </div>
        </>
      )}

      <Dialog open={filtersOpen} onClose={() => setFiltersOpen(false)} label="Filters" className="bras-drawer">
        <div className="bras-dialog-head">
          <h2>Filters</h2>
          <button type="button" className="bras-close" aria-label="Close filters" onClick={() => setFiltersOpen(false)}>×</button>
        </div>
        <div className="bras-drawer-groups">
          <section><h2>Size</h2>{sizeGroups}</section>
          <section>
            <h2>Style</h2>
            <div className="bras-size-row">
              {styles.map(s => <button key={s.id} className="bras-size" {...optionProps('style', s.id)}>{s.label}</button>)}
            </div>
          </section>
          <section>
            <h2>Colour</h2>
            <div className="bras-size-row">
              {colours.map(c => (
                <button key={c.group} className="bras-size bras-colour" {...optionProps('colour', c.group)}>
                  <span style={{ background: c.hex }} aria-hidden="true" />{c.group}
                </button>
              ))}
            </div>
          </section>
          <section>
            <h2>Price</h2>
            <div className="bras-size-row">
              {PRICE_RANGES.map(r => <button key={r.id} className="bras-size" {...optionProps('price', r.id)}>{r.label}</button>)}
            </div>
          </section>
        </div>
        <div className="bras-drawer-foot">
          <button type="button" className="bras-btn" onClick={clearAll} disabled={!applied.length}>Clear all</button>
          <button type="button" className="bras-btn bras-btn-dark" onClick={() => setFiltersOpen(false)}>Show {countText}</button>
        </div>
      </Dialog>

      <Dialog open={guideOpen} onClose={() => setGuideOpen(false)} label="Bra size guide" className="bras-guide">
        <div className="bras-dialog-head">
          <h2>Size guide</h2>
          <button type="button" className="bras-close" aria-label="Close size guide" onClick={() => setGuideOpen(false)}>×</button>
        </div>
        <table>
          <thead><tr>{SIZE_CHARTS.bras.headers.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>
            {SIZE_CHARTS.bras.rows.map(row => <tr key={row[0]}>{row.map((cell, i) => <td key={i}>{cell}</td>)}</tr>)}
          </tbody>
        </table>
        <p>Between sizes? <a className="bras-link" href={getGeneralQuestionUrl()} target="_blank" rel="noopener noreferrer">Ask us on WhatsApp</a></p>
      </Dialog>
    </div>
  )
}

export default Bras
