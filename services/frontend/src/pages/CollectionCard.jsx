import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import ProductImage from '../components/ProductImage'
import useCatalogPurchase from '../components/useCatalogPurchase'
import { brandName, fieldLabel, hasPrice, priceText } from './collectionModel'

const wishlistKey = 'unistyles_wishlist'

function readWishlist() {
  try {
    const ids = JSON.parse(localStorage.getItem(wishlistKey) || '[]')
    return Array.isArray(ids) ? ids : []
  } catch {
    return []
  }
}

export function useCollectionWishlist() {
  const [ids, setIds] = useState(readWishlist)
  const [error, setError] = useState(false)
  useEffect(() => {
    const sync = () => setIds(readWishlist())
    window.addEventListener('focus', sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener('focus', sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  function toggle(id) {
    const stored = readWishlist()
    const others = stored.filter(item => String(item) !== String(id))
    const next = others.length < stored.length ? others : [...stored, id]
    try {
      localStorage.setItem(wishlistKey, JSON.stringify(next))
      setIds(next)
      setError(false)
    } catch {
      setError(true)
    }
  }

  return { has: id => ids.some(item => String(item) === String(id)), toggle, error }
}

export default function CollectionCard({ item, metadata, onPreview, wishlist }) {
  const { product, fields } = item
  const { add, busy, error, sold, label, detailsOnly, remaining, added } = useCatalogPurchase(product)
  const detail = '/product/' + product.id
  const saved = wishlist.has(product.id)
  const showPhotos = product.galleryViews?.length > 0 || product.category?.slug === 'bras'
  const details = metadata.map(key => key === 'ingredients' ? product.keyIngredients : fields[key])
    .filter(Boolean).map(fieldLabel)

  return (
    <article className="uc-card">
      <Link to={detail} className="uc-card-link">
        <div className="uc-card-image">
          <ProductImage product={product} alt={product.name} loading="lazy" />
          {(sold || product.badge) && <span className={'uc-badge' + (sold ? ' uc-sold' : '')}>
            {sold ? 'Out of Stock' : product.badge}
          </span>}
        </div>
        <div className="uc-card-copy">
          {brandName(product) && <small>{brandName(product)}</small>}
          <h3>{product.name}</h3>
          {product.ref && <span className="uc-ref">{product.ref}</span>}
          {!!details.length && <span className="uc-metadata">{details.join(' · ')}</span>}
          <strong>{priceText(product)}</strong>
          {hasPrice(product) && product.compareAtPrice > product.price &&
            <del>XCG {Number(product.compareAtPrice).toFixed(2)}</del>}
        </div>
      </Link>
      <button type="button" className="uc-heart" aria-pressed={saved}
        aria-label={(saved ? 'Remove from wishlist' : 'Add to wishlist') + ' · ' + product.name}
        onClick={() => wishlist.toggle(product.id)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill={saved ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
        </svg>
      </button>
      <div className="uc-card-actions">
        {showPhotos ? <Link to={detail}>View photos</Link> :
          <button type="button" onClick={() => onPreview(product)}>Quick View</button>}
        {detailsOnly && !sold ? <Link className="uc-primary" to={detail}>{label}</Link> :
          <button type="button" className="uc-primary" disabled={sold || busy || remaining === 0}
            onClick={() => add()}>{label}</button>}
      </div>
      {error && <p role="alert" className="uc-feedback">{error}</p>}
      {added && <p role="status" className="uc-feedback">Added to cart</p>}
    </article>
  )
}
