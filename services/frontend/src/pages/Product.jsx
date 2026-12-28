import { useStoreContact } from '../hooks/useStoreContact'
import ProductGallery from '../components/BraGallery'
import { changeBraVariant, coverColor, initialBraVariant } from '../utils/braGallery'
import { availableBraVariants, compareSizes, normalizeBraColor, soldOutBraColors } from '../utils/braFilters'
import ProductImage from '../components/ProductImage'
import { useLocation, useParams, useSearchParams, Link } from 'react-router-dom'
import { useState, useEffect, useMemo, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useProduct, useProductsByCategory } from '../hooks/useProducts'
import { cartStore } from '../stores/cartStore'
import { getProductInquiryUrl } from '../utils/whatsapp'
import { useAuth } from '../contexts/AuthContext'

const swatches = {
  beige: '#dcc1a1', blanco: '#ffffff', negro: '#232323', verde: '#176451',
  gris: '#a3a5a6', rojo: '#b52432', orange: '#e65f38', mandarin: '#ff9439',
  'dark red': '#74223b', habano: '#a57456'
}

const optionsOf = value => String(value || '').split(/[,;|]/).map(s => s.trim()).filter(Boolean)

// Phone only: keeps the choice and Add to Cart in reach while the main button is off screen.
function BuyBar({ target, choice, price, onAdd, onChange, disabled, label, whatsapp }) {
  const [hidden, setHidden] = useState(true)
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setHidden(entry.isIntersecting))
    observer.observe(target.current)
    return () => observer.disconnect()
  }, [target])
  if (hidden) return null
  // Rendered in body: an animated page wrapper would trap position: fixed.
  return createPortal(<div className="buy-bar" role="region" aria-label="Buy this product">
    <button type="button" className="buy-bar-choice" onClick={onChange}>
      <strong>XCG {price}</strong>
      <span>{choice ? <>{choice} · <u>Change</u></> : <u>See options</u>}</span>
    </button>
    <button type="button" className="btn-shop" onClick={onAdd} disabled={disabled}>{label}</button>
    <a className="buy-bar-chat" href={whatsapp} target="_blank" rel="noopener noreferrer" aria-label="Ask about this product on WhatsApp">
      <i className="fab fa-whatsapp" aria-hidden="true" />
    </a>
  </div>, document.body)
}

function Product() {
  const { id } = useParams()
  return <ProductDetail key={id} id={id} />
}

function ProductDetail({ id }) {
  const { chat } = useStoreContact()
  const [filters, setFilters] = useSearchParams()
  const [otherSize, setOtherSize] = useState('')
  const buyRef = useRef(null)
  const optionsRef = useRef(null)
  const [otherColor, setOtherColor] = useState('')
  const [selectionNotice, setSelectionNotice] = useState('')
  const [quantity, setQuantity] = useState(1)
  const [adding, setAdding] = useState(false)
  const [added, setAdded] = useState(false)
  const [cart, setCart] = useState(cartStore.getCart)
  const [reviewStatus, setReviewStatus] = useState('loading')
  const [reviewRefresh, setReviewRefresh] = useState(0)
  const [reviewPage, setReviewPage] = useState(1)
  const [reviewPages, setReviewPages] = useState(0)
  const [reviewError, setReviewError] = useState('')
  useEffect(() => { setCart(cartStore.getCart()); return cartStore.subscribe(setCart) }, [])
  const [reviews, setReviews] = useState([])
  const [reviewSummary, setReviewSummary] = useState(null)
  const [showReviewForm, setShowReviewForm] = useState(false)
  const [reviewForm, setReviewForm] = useState({ rating: 5, title: '', comment: '' })
  const [reviewSubmitting, setReviewSubmitting] = useState(false)
  const { isAuthenticated, request, sessionId } = useAuth()
  const { pathname, search, hash } = useLocation()
  const [submitted, setSubmitted] = useState(false)
  useEffect(() => {
    setShowReviewForm(false)
    setReviewError('')
    setSubmitted(false)
    setReviewForm({ rating: 5, title: '', comment: '' })
  }, [sessionId])

  // Product detail includes the gallery and variant stock from Directus.
  const { data: product, isLoading, error, refetch } = useProduct(id)
  useEffect(() => {
    if (hash !== '#reviews' || !product?.id || reviewStatus === 'loading') return
    const frame = requestAnimationFrame(() => document.getElementById('reviews')?.scrollIntoView())
    return () => cancelAnimationFrame(frame)
  }, [hash, product?.id, reviewStatus])

  // Get category slug for related products
  const categorySlug = product?.category?.slug || product?.categorySlug

  const isBra = categorySlug === 'bras'
  const showGallery = isBra || product?.galleryViews?.length > 0
  const braVariants = useMemo(() => isBra ? availableBraVariants(product) : [], [isBra, product])
  // Resolve the URL against fresh inventory before displaying a photo or enabling purchase.
  const chosenVariant = isBra
    ? initialBraVariant(product, braVariants, filters.get('size'), filters.get('color'))
    : undefined
  const selectedSize = isBra ? chosenVariant?.size || '' : otherSize
  const soldColors = isBra ? soldOutBraColors(product, braVariants) : []
  // Links to a sold-out color must keep its own photo and never select a different SKU.
  const soldColor = soldColors.find(color => normalizeBraColor(color) === normalizeBraColor(filters.get('color')))
  const selectedColor = isBra ? chosenVariant?.color || soldColor || '' : otherColor
  const categoryPath = categorySlug === 'colonias' ? 'perfume' : categorySlug

  // Fetch related products from same category
  const { data: relatedData } = useProductsByCategory(categorySlug, {
    limit: 12,
    enabled: !!categorySlug
  })

  // Filter out current product from related products
  const relatedProducts = useMemo(() => {
    if (!relatedData?.products || !product) return []
    return relatedData.products
      .filter(p => p.id !== product.id && (product.legacyId == null || p.legacyId !== product.legacyId))
      .sort((a,b) => Number(b.inStock) - Number(a.inStock))
      .slice(0, 4)
  }, [relatedData?.products, product])

  useEffect(() => {
    if (!product) return
    const requested = Number(filters.get('quantity'))
    if (!isBra) {
      const first = product.variants?.find(v => v?.inStock && v.stockQuantity > 0)
      const sizes = optionsOf(product.size), colors = optionsOf(product.color)
      setOtherColor(first?.color || (colors.length === 1 ? colors[0] : ''))
      setOtherSize(first?.size || (sizes.length === 1 ? sizes[0] : ''))
    }
    setQuantity(!product.variants?.length && Number.isInteger(requested) && requested > 0 &&
      requested <= Math.min(99, product.stockQuantity ?? 1) ? requested : 1)
    setSelectionNotice('')
  }, [product, isBra])

  useEffect(() => {
    if (!product?.id) return
    const controller = new AbortController()
    setReviewStatus('loading')
    fetch('/api/reviews/product/' + product.id + '?page=' + reviewPage, { signal: controller.signal, cache: 'no-store' })
      .then(async r => {
        if (!r.ok) throw new Error('Review service unavailable')
        const data = await r.json()
        if (!Array.isArray(data.reviews) || !data.summary) throw new Error('Missing reviews')
        if (controller.signal.aborted) return
        setReviews(data.reviews)
        setReviewSummary(data.summary)
        setReviewPages(data.pagination?.totalPages || 0)
        setReviewStatus('ready')
      }).catch(() => { if (!controller.signal.aborted) setReviewStatus('error') })
    return () => controller.abort()
  }, [product?.id, reviewRefresh, reviewPage])

  const handleReviewSubmit = async (e) => {
    e.preventDefault()
    if (!isAuthenticated || !product || reviewSubmitting || submitted) return
    setReviewSubmitting(true)
    setReviewError('')
    try {
      const data = await request('reviews', { body: { productId: product.id, ...reviewForm } })
      if (!data.review?.id) throw new Error('Review submission could not be confirmed. Refresh the page to check.')
      setSubmitted(true)
      setReviewPage(1)
      setReviewRefresh(v => v + 1)
      setShowReviewForm(false)
      setReviewForm({ rating: 5, title: '', comment: '' })
    } catch (error) { setReviewError(error.message || 'Failed to submit review. Try again.') }
    finally { setReviewSubmitting(false) }
  }

  if (isLoading) {
    return (
      <div style={{ padding: '100px 20px', textAlign: 'center' }}>
        <p>Loading product...</p>
      </div>
    )
  }

  if (error) {
    return (
      <div role="alert" style={{ padding: '100px 20px', textAlign: 'center' }}>
        <h2>Could not load this product</h2>
        <button type="button" className="btn-shop" onClick={() => refetch()}>Try again</button>
      </div>
    )
  }

  if (!product) {
    return (
      <div style={{ padding: '100px 20px', textAlign: 'center' }}>
        <h2>Product not found</h2>
        <Link to="/" style={{ color: 'var(--muted-gold)' }}>Return to Home</Link>
      </div>
    )
  }

  // The legacy import filled every missing gender with 'unisex', bras included.
  const displayGender = /^unisex$/i.test(product.gender?.trim()) ? null : product.gender
  const garment = ['panties', 'shapewear'].includes(categorySlug)
  const others = !isBra ? (product.variants || []).filter(v => v?.inStock && v.stockQuantity > 0) : []
  const sizes = isBra ? [...new Set(braVariants
    .filter(v => !selectedColor || normalizeBraColor(v.color) === normalizeBraColor(selectedColor))
    .map(v => v.size))].sort(compareSizes) : others.length ? [...new Set(others
      .filter(v => (v.color || '') === selectedColor).map(v => v.size).filter(Boolean))] : optionsOf(product.size)
  const colors = isBra ? [...new Map(braVariants.filter(v => v.color)
    .map(v => [normalizeBraColor(v.color), v.color])).values()] :
    others.length ? [...new Set(others.map(v => v.color).filter(Boolean))] : optionsOf(product.color)
  const choice = isBra ? chosenVariant : others.find(v => (v.size || '') === selectedSize && (v.color || '') === selectedColor)
  const price = Number(choice?.price ?? product.price)
  const pricePending = !Number.isFinite(price) || price <= 0
  const missingOption = !isBra && Boolean((sizes.length && !selectedSize) || (colors.length && !selectedColor) ||
    (garment && !sizes.length) || (product.variants?.length && !choice))
  const remaining = choice?.stockQuantity ?? product.stockQuantity
  const needsBraSelection = isBra && !chosenVariant && !soldColor && braVariants.length > 0
  const unavailable = product.inStock === false || (remaining != null && remaining <= 0) || (isBra && !chosenVariant)
  const reserved = cart.find(i => String(i.id) === String(product.id) && i.size === selectedSize && i.color === selectedColor)?.quantity || 0
  const maxQuantity = Math.max(0, Math.min(99, remaining ?? 99) - reserved)
  const canAdd = !unavailable && !pricePending && !missingOption && quantity <= maxQuantity && !adding
  const whatsappUrl = getProductInquiryUrl({ name: product.name, ref: product.ref, size: selectedSize, color: selectedColor, quantity }, chat)
  const handleAddToCart = async () => {
    if (!canAdd) return
    setAdding(true)
    const success = await cartStore.addItem({ ...product, price, stockQuantity: remaining }, quantity, selectedSize, selectedColor)
    setAdding(false)
    setAdded(success)
    if (success) setQuantity(1)
  }

  const referenceOnly = isBra && colors.length + soldColors.length > 1 && !coverColor(product) && !!selectedColor &&
    !product.galleryViews?.some(photo => normalizeBraColor(photo.color) === normalizeBraColor(selectedColor))
  const selectVariant = choice => {
    const next = changeBraVariant(braVariants, chosenVariant, choice)
    if (!next) return
    const params = new URLSearchParams(filters)
    params.set('size', next.size)
    if (next.color) params.set('color', next.color)
    else params.delete('color')
    setSelectionNotice(choice.color && selectedSize && next.size !== selectedSize
      ? 'Size changed to ' + next.size + ' for ' + next.color + '.'
      : choice.size && selectedColor && next.color !== selectedColor
        ? 'Color changed to ' + next.color + ' for size ' + next.size + '.' : '')
    setAdded(false)
    setQuantity(1)
    setFilters(params, { replace: true, preventScrollReset: true })
  }

  return (
    <>
      {/* Breadcrumb */}
      <div style={{ background: 'var(--cream-bg)', padding: '15px 0' }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '0 20px', fontSize: '13px' }}>
          <Link to="/" style={{ color: 'var(--charcoal)', textDecoration: 'none' }}>Home</Link>
          <span style={{ margin: '0 10px', color: 'var(--text-tertiary)' }}>/</span>
          {categoryPath && <>
            <Link to={'/' + categoryPath} style={{ color: 'var(--charcoal)', textDecoration: 'none' }}>
              {categorySlug === 'colonias' ? 'Perfumes' : product.category?.name || product.categoryName || categorySlug}
            </Link>
            <span style={{ margin: '0 10px', color: 'var(--text-tertiary)' }}>/</span>
          </>}
          <span style={{ color: 'var(--muted-gold)' }}>{product.name}</span>
        </div>
      </div>

      {/* Product Detail */}
      <section style={{ padding: showGallery ? '16px 0 60px' : '60px 0', background: 'var(--white)' }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '0 20px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))', gap: showGallery ? '24px 60px' : '60px', alignItems: 'start' }}>
            <div style={{ minWidth: 0 }}>
              {isBra && (colors.length > 0 || soldColors.length > 0) && (
                <div className="bh-colors" role="group" aria-label="Choose a color">
                  <p aria-live="polite">
                    <strong>Color</strong> {selectedColor}{soldColor && ' · Out of stock'}
                    {selectedSize && <> · Size {selectedSize}</>}
                  </p>
                  <div className="bh-color-options">
                    {colors.map(color => (
                      <button key={color} type="button"
                        aria-pressed={normalizeBraColor(selectedColor) === normalizeBraColor(color)}
                        onClick={() => selectVariant({ color })}>
                        {Object.hasOwn(swatches, normalizeBraColor(color)) &&
                          <span aria-hidden="true" className="bh-swatch" style={{ backgroundColor: swatches[normalizeBraColor(color)] }} />}
                        {color}
                      </button>
                    ))}
                    {soldColors.map(color => (
                      <button key={color} type="button" disabled>
                        <span>{color}</span> · Out of stock
                      </button>
                    ))}
                  </div>
                  {selectionNotice && <p role="status">{selectionNotice}</p>}
                </div>
              )}
              <div style={{ position: 'relative' }}>
                {showGallery ? <ProductGallery product={product} color={selectedColor}
                  referenceOnly={referenceOnly} key={product.id + ':' + selectedColor} /> : (
                  <ProductImage product={product} alt={product.name}
                    style={{ width: '100%', height: 'min(500px, 65vh)', objectFit: 'contain', borderRadius: '10px', background: 'var(--light-cream)' }} />
                )}
                {/* Stock badge */}
                {unavailable && (
                  <div style={{ position: 'absolute', top: '15px', left: '15px', background: '#dc3545', color: '#fff', padding: '6px 14px', borderRadius: '4px', fontSize: '12px', fontWeight: '600' }}>
                    {needsBraSelection ? 'Select an available size and color' : 'Out of Stock'}
                  </div>
                )}
                {product.badge && (
                  <div style={{ position: 'absolute', top: '15px', right: '15px', background: product.badge === 'New' ? 'var(--muted-gold)' : 'var(--dark)', color: '#fff', padding: '6px 14px', borderRadius: '4px', fontSize: '12px', fontWeight: '600', textTransform: 'uppercase' }}>
                    {product.badge}
                  </div>
                )}
              </div>
            </div>

            {/* Product Info */}
            <div>
              {product.brand && (
                <p style={{ fontSize: '12px', color: 'var(--muted-gold)', marginBottom: '5px', textTransform: 'uppercase', letterSpacing: '1px' }}>
                  {typeof product.brand === 'object' ? product.brand.name : product.brand}
                </p>
              )}
              <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: '32px', marginBottom: '10px', color: 'var(--dark)' }}>
                {product.name}
              </h1>
              <p style={{ fontSize: '12px', color: 'var(--dark-warmth)', marginBottom: '20px' }}>
                {product.ref}
                {!unavailable && remaining > 0 && remaining <= 5 && (
                  <span aria-live="polite" style={{ marginLeft: '15px', color: '#945116', fontWeight: '600' }}>
                    {remaining} in stock{isBra ? ' · ' + selectedColor + ' ' + selectedSize : ''}
                  </span>
                )}
              </p>
              {/* Price with sale/discount display */}
              <div style={{ marginBottom: '25px' }}>
                {pricePending ? <Link to="/contact">Ask us to confirm the price</Link> : product.compareAtPrice && product.compareAtPrice > price ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                    <span style={{ fontSize: '28px', fontWeight: '600', color: '#c0392b' }}>
                      XCG {price}
                    </span>
                    <span style={{ fontSize: '18px', color: 'var(--text-tertiary)', textDecoration: 'line-through' }}>
                      XCG {product.compareAtPrice}
                    </span>
                    <span style={{ background: '#c0392b', color: '#fff', padding: '3px 10px', borderRadius: '4px', fontSize: '13px', fontWeight: '600' }}>
                      -{Math.round((1 - price / product.compareAtPrice) * 100)}%
                    </span>
                  </div>
                ) : (
                  <span style={{ fontSize: '28px', fontWeight: '600', color: 'var(--charcoal)' }}>
                    XCG {price}
                  </span>
                )}
              </div>
              {product.description && (
                <p style={{ fontSize: '14px', color: 'var(--charcoal)', lineHeight: '1.8', marginBottom: '30px' }}>
                  {product.description}
                </p>
              )}

              {/* Size Selection */}
              <span ref={optionsRef} />
              {sizes.length > 0 && (
                <div style={{ marginBottom: '25px' }}>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', marginBottom: '10px' }}>
                    {isBra && selectedColor ? 'Available sizes in ' + selectedColor : 'Size'}
                  </label>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {sizes.map((size) => (
                      <button
                        type="button"
                        key={size}
                        aria-pressed={selectedSize === size}
                        onClick={() => { setAdded(false); setQuantity(1); isBra ? selectVariant({ size }) : setOtherSize(size) }}
                        style={{
                          padding: '10px 18px',
                          border: selectedSize === size ? '2px solid var(--dark)' : '1px solid var(--border)',
                          borderRadius: '5px',
                          background: selectedSize === size ? 'var(--dark)' : 'var(--white)',
                          color: selectedSize === size ? 'var(--white)' : 'var(--dark)',
                          cursor: 'pointer',
                          fontSize: '13px',
                          fontWeight: '500'
                        }}
                      >
                        {size}
                      </button>
                    ))}
                  </div>
                  {isBra && <details className="bh-size-help">
                    <summary>How to read your size</summary>
                    <p>{sizes.every(size => !/^\d{2}/.test(size))
                      ? 'This style uses letter sizes. Check the letter on the fit label of the same style. XL means extra large and may fit several band and cup combinations.'
                      : 'In a size like 38C, 38 is the band size and C is the cup. Check both on the label of a bra that fits you well.'}</p>
                    <p>Choose a color first to see the sizes in stock. Need help? Ask us on WhatsApp with the reference above.</p>
                  </details>}
                </div>
              )}

              {/* Color Selection */}
              {!isBra && colors.length > 0 && (
                <div style={{ marginBottom: '25px' }}>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', marginBottom: '10px' }}>
                    Color
                  </label>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {colors.map((color) => (
                      <button
                        key={color}
                        aria-pressed={selectedColor === color}
                        onClick={() => { setOtherColor(color); setAdded(false); if (others.length) setOtherSize(others.find(v => v.color === color)?.size || ''); setQuantity(1) }}
                        style={{
                          padding: '10px 18px',
                          border: selectedColor === color ? '2px solid var(--dark)' : '1px solid var(--border)',
                          borderRadius: '5px',
                          background: selectedColor === color ? 'var(--dark)' : 'var(--white)',
                          color: selectedColor === color ? 'var(--white)' : 'var(--dark)',
                          cursor: 'pointer',
                          fontSize: '13px',
                          fontWeight: '500'
                        }}
                      >
                        {color}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Quantity */}
              <div style={{ marginBottom: '30px' }}>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', marginBottom: '10px' }}>
                  Quantity
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <button
                    aria-label="Decrease quantity" disabled={unavailable || quantity <= 1 || adding}
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    style={{ width: '40px', height: '40px', border: '1px solid var(--border)', background: 'var(--white)', cursor: 'pointer', fontSize: '18px', borderRadius: '5px' }}
                  >
                    -
                  </button>
                  <span style={{ padding: '0 20px', fontSize: '16px', fontWeight: '500' }}>{quantity}</span>
                  <button
                    aria-label="Increase quantity" disabled={unavailable || pricePending || missingOption || quantity >= maxQuantity || adding}
                    onClick={() => setQuantity(Math.min(maxQuantity, quantity + 1))}
                    style={{ width: '40px', height: '40px', border: '1px solid var(--border)', background: 'var(--white)', cursor: 'pointer', fontSize: '18px', borderRadius: '5px' }}
                  >
                    +
                  </button>
                </div>
              </div>

              {added && reserved > 0 && <p role="status">Added to cart · {reserved} in cart. <Link to="/checkout">View checkout</Link></p>}
              {missingOption && !unavailable && <p role="status">Choose an available option or <Link to="/contact">ask us to confirm the size</Link>.</p>}
              {/* Action Buttons */}
              <div ref={buyRef} style={{ display: 'flex', gap: '15px', marginBottom: '30px', flexWrap: 'wrap' }}>
                <button
                  className="btn-shop"
                  style={{ flex: '1 1 200px', opacity: unavailable ? 0.5 : 1 }}
                  onClick={handleAddToCart}
                  disabled={!canAdd}
                >
                  {needsBraSelection ? 'Choose size and color' : unavailable ? 'Out of Stock' : pricePending ? 'Price pending' : adding ? 'Adding…' : missingOption ? 'Select available options' : maxQuantity === 0 ? 'All available units in cart' : 'Add to Cart'}
                </button>
                {!unavailable && !pricePending && !missingOption && <a
                  href={whatsappUrl}
                  className="btn-whatsapp"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ flex: '1 1 200px', textAlign: 'center' }}
                >
                  <i className="fab fa-whatsapp"></i>
                  Order via WhatsApp
                </a>}
              </div>

              {/* Product Attributes — Fragrance notes, skincare info, etc. */}
              {product.notes && (product.notes.top || product.notes.middle || product.notes.base) && (
                <div style={{ marginBottom: '25px', padding: '20px', background: 'var(--cream-bg)', borderRadius: '8px' }}>
                  <h4 style={{ fontSize: '14px', fontWeight: '600', marginBottom: '15px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Fragrance Notes</h4>
                  {product.notes.top && (
                    <div style={{ marginBottom: '10px' }}>
                      <span style={{ fontSize: '12px', fontWeight: '600', color: 'var(--muted-gold)' }}>Top Notes: </span>
                      <span style={{ fontSize: '13px' }}>{product.notes.top}</span>
                    </div>
                  )}
                  {product.notes.middle && (
                    <div style={{ marginBottom: '10px' }}>
                      <span style={{ fontSize: '12px', fontWeight: '600', color: 'var(--muted-gold)' }}>Heart Notes: </span>
                      <span style={{ fontSize: '13px' }}>{product.notes.middle}</span>
                    </div>
                  )}
                  {product.notes.base && (
                    <div>
                      <span style={{ fontSize: '12px', fontWeight: '600', color: 'var(--muted-gold)' }}>Base Notes: </span>
                      <span style={{ fontSize: '13px' }}>{product.notes.base}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Product Specs — volume, concentration, SPF, material, compression, etc. */}
              {(product.volume || product.concentration || product.spf || product.material || product.compression || displayGender || product.fragranceFamily || product.skinType || product.keyIngredients) && (
                <div style={{ marginBottom: '25px', padding: '20px', background: 'var(--cream-bg)', borderRadius: '8px' }}>
                  <h4 style={{ fontSize: '14px', fontWeight: '600', marginBottom: '15px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Specifications</h4>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '13px' }}>
                    {product.volume && <div><span style={{ color: 'var(--text-tertiary)' }}>Volume:</span> {product.volume}</div>}
                    {product.concentration && <div><span style={{ color: 'var(--text-tertiary)' }}>Concentration:</span> {product.concentration}</div>}
                    {displayGender && <div><span style={{ color: 'var(--text-tertiary)' }}>For:</span> {displayGender}</div>}
                    {product.fragranceFamily && <div><span style={{ color: 'var(--text-tertiary)' }}>Family:</span> {product.fragranceFamily}</div>}
                    {product.spf && <div><span style={{ color: 'var(--text-tertiary)' }}>SPF:</span> {product.spf}</div>}
                    {product.skinType && <div><span style={{ color: 'var(--text-tertiary)' }}>Skin Type:</span> {product.skinType}</div>}
                    {product.material && <div><span style={{ color: 'var(--text-tertiary)' }}>Material:</span> {product.material}</div>}
                    {product.compression && <div><span style={{ color: 'var(--text-tertiary)' }}>Compression:</span> {product.compression}</div>}
                  </div>
                  {product.keyIngredients && (
                    <div style={{ marginTop: '10px', fontSize: '13px' }}>
                      <span style={{ color: 'var(--text-tertiary)' }}>Key Ingredients:</span> {product.keyIngredients}
                    </div>
                  )}
                </div>
              )}

              {/* Features */}
              <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: '25px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
                  <i className="fas fa-truck" style={{ color: 'var(--muted-gold)' }}></i>
                  <span style={{ fontSize: '13px' }}><Link to="/shipping">Check delivery options for your area</Link></span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
                  <i className="fas fa-undo" style={{ color: 'var(--muted-gold)' }}></i>
                  <span style={{ fontSize: '13px' }}><Link to="/terms">Read the return conditions</Link></span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <i className="fas fa-shield-alt" style={{ color: 'var(--muted-gold)' }}></i>
                  <span style={{ fontSize: '13px' }}><Link to="/contact">Ask us about this product</Link></span>
                </div>
              </div>
            </div>
          </div>

          {!unavailable && !pricePending && <BuyBar target={buyRef} price={price} whatsapp={whatsappUrl} disabled={!canAdd} onAdd={handleAddToCart}
            choice={[selectedSize, selectedColor].filter(Boolean).join(' · ')}
            onChange={() => optionsRef.current.scrollIntoView({ block: 'center' })}
            label={adding ? 'Adding…' : added && reserved > 0 ? 'Added ✓' : missingOption ? 'Choose options' : maxQuantity === 0 ? 'All in cart' : 'Add to Cart'} />}

          {/* Reviews Section */}
          <div id="reviews" style={{ marginTop: '80px', scrollMarginTop: '120px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '30px' }}>
              <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: '28px' }}>
                Customer Reviews
                {reviewStatus === 'ready' && reviewSummary && reviewSummary.totalReviews > 0 && (
                  <span style={{ fontSize: '16px', fontWeight: '400', color: 'var(--dark-warmth)', marginLeft: '15px' }}>
                    ({reviewSummary.totalReviews} review{reviewSummary.totalReviews !== 1 ? 's' : ''})
                  </span>
                )}
              </h2>
              {isAuthenticated && !submitted && !showReviewForm && reviewStatus === 'ready' && (
                <button onClick={() => setShowReviewForm(true)} className="btn-shop" style={{ padding: '10px 25px', fontSize: '13px' }}>
                  Write a Review
                </button>
              )}
            </div>

            {/* Rating Summary */}
            {reviewStatus === 'ready' && reviewSummary && reviewSummary.totalReviews > 0 && (
              <div style={{ display: 'flex', gap: '40px', alignItems: 'center', marginBottom: '30px', padding: '20px', background: 'var(--cream-bg)', borderRadius: '10px' }}>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: '48px', fontWeight: '700', color: 'var(--dark)' }}>{reviewSummary.averageRating.toFixed(1)}</div>
                  <div style={{ color: 'var(--muted-gold)', fontSize: '20px' }}>
                    {'★'.repeat(Math.round(reviewSummary.averageRating))}{'☆'.repeat(5 - Math.round(reviewSummary.averageRating))}
                  </div>
                </div>
                <div style={{ flex: 1 }}>
                  {[5, 4, 3, 2, 1].map(star => {
                    const count = reviewSummary.distribution?.[star] || 0
                    const pct = reviewSummary.totalReviews > 0 ? (count / reviewSummary.totalReviews * 100) : 0
                    return (
                      <div key={star} style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '4px' }}>
                        <span style={{ fontSize: '13px', width: '30px' }}>{star} ★</span>
                        <div style={{ flex: 1, height: '8px', background: 'var(--border-light)', borderRadius: '4px', overflow: 'hidden' }}>
                          <div style={{ width: `${pct}%`, height: '100%', background: 'var(--muted-gold)', borderRadius: '4px' }} />
                        </div>
                        <span style={{ fontSize: '12px', color: 'var(--text-tertiary)', width: '25px' }}>{count}</span>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {submitted && <p role="status">Thank you. Your review was submitted.</p>}
            {!isAuthenticated && reviewStatus === 'ready' && reviews.length > 0 && (
              <p><Link to="/login" state={{ from: { pathname, search, hash: '#reviews' } }}>Log in to write a review</Link></p>
            )}
            {reviewError && <p role="alert">{reviewError}</p>}
            {/* Review Form */}
            {isAuthenticated && showReviewForm && (
              <form onSubmit={handleReviewSubmit} style={{ padding: '25px', background: 'var(--cream-bg)', borderRadius: '10px', marginBottom: '30px' }}>
                <h4 style={{ marginBottom: '20px', fontSize: '16px' }}>Your Review</h4>
                <div style={{ marginBottom: '15px' }}>
                  <label style={{ display: 'block', marginBottom: '8px', fontSize: '13px', fontWeight: '600' }}>Rating</label>
                  <div style={{ display: 'flex', gap: '5px' }}>
                    {[1, 2, 3, 4, 5].map(star => (
                      <button key={star} type="button" aria-pressed={star === reviewForm.rating} onClick={() => setReviewForm(f => ({ ...f, rating: star }))}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '28px', color: star <= reviewForm.rating ? 'var(--muted-gold)' : 'var(--border)' }}
                        aria-label={`Rate ${star} star${star > 1 ? 's' : ''}`}
                      >★</button>
                    ))}
                  </div>
                </div>
                <div style={{ marginBottom: '15px' }}>
                  <label style={{ display: 'block', marginBottom: '8px', fontSize: '13px', fontWeight: '600' }}>Title (optional)</label>
                  <input aria-label="Review title" type="text" value={reviewForm.title} onChange={e => setReviewForm(f => ({ ...f, title: e.target.value }))}
                    style={{ width: '100%', padding: '10px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }}
                    placeholder="Summarize your experience" maxLength={200} />
                </div>
                <div style={{ marginBottom: '20px' }}>
                  <label style={{ display: 'block', marginBottom: '8px', fontSize: '13px', fontWeight: '600' }}>Comment (optional)</label>
                  <textarea aria-label="Review comment" value={reviewForm.comment} onChange={e => setReviewForm(f => ({ ...f, comment: e.target.value }))}
                    style={{ width: '100%', padding: '10px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px', minHeight: '80px' }}
                    placeholder="Tell others about your experience" maxLength={2000} />
                </div>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button type="submit" className="btn-shop" disabled={reviewSubmitting} style={{ padding: '10px 30px' }}>
                    {reviewSubmitting ? 'Submitting...' : 'Submit Review'}
                  </button>
                  <button type="button" disabled={reviewSubmitting} onClick={() => {setShowReviewForm(false); setReviewError('')}} className="btn-outline" style={{ padding: '10px 20px' }}>
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {/* Review List */}
            {reviewStatus === 'loading' ? <p role="status">Loading reviews…</p> : reviewStatus === 'error'
              ? <p role="status">Reviews are temporarily unavailable. <button onClick={() => setReviewRefresh(v => v + 1)}>Try again</button></p>
              : reviews.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                {reviews.map(review => (
                  <div key={review.id} style={{ padding: '20px', background: 'var(--white)', border: '1px solid var(--border-light)', borderRadius: '10px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <span style={{ color: 'var(--muted-gold)', fontSize: '16px' }}>
                          {'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}
                        </span>
                        {review.isVerified && (
                          <span style={{ fontSize: '11px', color: '#3D7A5F', background: '#E8F5E9', padding: '2px 8px', borderRadius: '3px' }}>
                            Verified Purchase
                          </span>
                        )}
                      </div>
                      <span style={{ fontSize: '12px', color: 'var(--text-tertiary)' }}>
                        {new Date(review.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    {review.title && <p style={{ fontWeight: '600', marginBottom: '5px', fontSize: '15px' }}>{review.title}</p>}
                    {review.comment && <p style={{ fontSize: '14px', color: 'var(--charcoal)', lineHeight: '1.6' }}>{review.comment}</p>}
                    <p style={{ fontSize: '12px', color: 'var(--text-tertiary)', marginTop: '8px' }}>— {review.author}</p>
                  </div>
                ))}
              </div>
            ) : !showReviewForm && (
              <div style={{ textAlign: 'center', padding: '40px', background: 'var(--cream-bg)', borderRadius: '10px' }}>
                <p style={{ fontSize: '16px', marginBottom: '10px' }}>No reviews yet</p>
                <p style={{ fontSize: '13px', color: 'var(--dark-warmth)' }}>
                  {isAuthenticated ? 'Be the first to review this product!' : <Link to="/login" state={{ from: { pathname, search, hash: '#reviews' } }}>Log in to write a review</Link>}
                </p>
              </div>
            )}
            {reviewStatus === 'ready' && reviewPages > 1 && <div>
              <button disabled={reviewPage <= 1} onClick={() => setReviewPage(p => p - 1)}>Previous reviews</button>
              <span> {reviewPage} / {reviewPages} </span>
              <button disabled={reviewPage >= reviewPages} onClick={() => setReviewPage(p => p + 1)}>Next reviews</button>
            </div>}
          </div>

          {/* Related Products */}
          {relatedProducts.length > 0 && (
            <div style={{ marginTop: '80px' }}>
              <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: '28px', textAlign: 'center', marginBottom: '40px' }}>
                You May Also Like
              </h2>
              <div className="products-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))' }}>
                {relatedProducts.map((relatedProduct) => (
                  <Link to={`/product/${relatedProduct.id}`} className="product-card" key={relatedProduct.id}>
                    <div className="product-image">
                      <ProductImage product={relatedProduct} alt={relatedProduct.name} />
                      {relatedProduct.badge && (
                        <span className={`product-badge ${relatedProduct.badge === 'New' ? 'new' : ''}`}>
                          {relatedProduct.badge}
                        </span>
                      )}
                    </div>
                    <div className="product-info">
                      {relatedProduct.brand && <p className="product-brand">{typeof relatedProduct.brand === 'object' ? relatedProduct.brand.name : relatedProduct.brand}</p>}
                      <p className="product-ref">{relatedProduct.ref}</p>
                      <h3 className="product-name">{relatedProduct.name}</h3>
                      <p className="product-price">{relatedProduct.price > 0 ? 'XCG ' + relatedProduct.price : 'Price pending'}</p>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </>
  )
}

export default Product
