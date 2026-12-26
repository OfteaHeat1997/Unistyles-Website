import { FreeMinimum } from '../hooks/useDeliveryZones'
import ProductGallery from '../components/BraGallery'
import { changeBraVariant, coverColor, getBraViews, initialBraVariant } from '../utils/braGallery'
import { availableBraVariants, compareSizes, normalizeBraColor, normalizeBraSize, soldOutBraColors } from '../utils/braFilters'
import ProductImage from '../components/ProductImage'
import { useParams, useSearchParams, Link } from 'react-router-dom'
import { useState, useEffect, useMemo } from 'react'
import { useProduct, useProductsByCategory } from '../hooks/useProducts'
import { cartStore } from '../stores/cartStore'
import { useStoreContact } from '../hooks/useStoreContact'
import { getProductInquiryUrl } from '../utils/whatsapp'
import { useAuth } from '../contexts/AuthContext'

const swatches = {
  beige: '#dcc1a1', blanco: '#ffffff', negro: '#232323', verde: '#176451',
  gris: '#a3a5a6', rojo: '#b52432', orange: '#e65f38', mandarin: '#ff9439',
  'dark red': '#74223b', habano: '#a57456'
}

function Product() {
  const { chat } = useStoreContact()
  const { id } = useParams()
  const [filters, setFilters] = useSearchParams()
  const [otherSize, setOtherSize] = useState('')
  const [otherColor, setOtherColor] = useState('')
  const [selectionNotice, setSelectionNotice] = useState('')
  const [quantity, setQuantity] = useState(1)
  const [reviews, setReviews] = useState([])
  const [reviewSummary, setReviewSummary] = useState(null)
  const [showReviewForm, setShowReviewForm] = useState(false)
  const [reviewForm, setReviewForm] = useState({ rating: 5, title: '', comment: '' })
  const [reviewSubmitting, setReviewSubmitting] = useState(false)
  const { user, isAuthenticated, token } = useAuth()

  // Product detail includes the gallery and variant stock from Directus.
  const { data: product, isLoading, error, refetch } = useProduct(id)

  // Get category slug for related products
  const categorySlug = product?.category?.slug || product?.categorySlug

  const isBra = categorySlug === 'bras'
  const showGallery = isBra || (categorySlug === 'bloqueador' && product.galleryViews?.length > 0)
  const braVariants = useMemo(() => isBra ? availableBraVariants(product) : [], [isBra, product])
  // Resolve the URL against fresh inventory before displaying a photo or enabling purchase.
  const chosenVariant = isBra
    ? initialBraVariant(product, braVariants, normalizeBraSize(filters.get('size')), filters.get('color'))
    : undefined
  const selectedSize = isBra ? chosenVariant?.size || '' : otherSize
  const soldColors = isBra ? soldOutBraColors(product, braVariants) : []
  // Links to a sold-out color must keep its own photo and never select a different SKU.
  const soldColor = soldColors.find(color => normalizeBraColor(color) === normalizeBraColor(filters.get('color')))
  const selectedColor = isBra ? chosenVariant?.color || soldColor || '' : otherColor
  const categoryPath = categorySlug === 'colonias' ? 'perfume' : categorySlug

  // Fetch related products from same category
  const { data: relatedData } = useProductsByCategory(categorySlug, {
    limit: 5,
    enabled: !!categorySlug
  })

  // Filter out current product from related products
  const relatedProducts = useMemo(() => {
    if (!relatedData?.products || !product) return []
    return relatedData.products
      .filter(p => p.id !== product.id && (product.legacyId == null || p.legacyId !== product.legacyId))
      .slice(0, 4)
  }, [relatedData?.products, product])

  useEffect(() => {
    if (!product) return
    setQuantity(1)
    setSelectionNotice('')
    if (!isBra) {
      setOtherColor(product.color || '')
      setOtherSize(product.size || '')
    }
  }, [product, isBra])

  // Fetch reviews
  useEffect(() => {
    if (!product) return
    fetch(`/api/reviews/product/${product.id}`)
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data) {
          setReviews(data.reviews || [])
          setReviewSummary(data.summary || null)
        }
      })
      .catch(() => {})
  }, [product])

  const handleReviewSubmit = async (e) => {
    e.preventDefault()
    if (!isAuthenticated || !product) return
    setReviewSubmitting(true)
    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ productId: product.id, ...reviewForm })
      })
      const data = await res.json()
      if (res.ok) {
        setReviews(prev => [{ ...data.review, author: `${user.firstName} ${user.lastName?.charAt(0)}.` }, ...prev])
        setReviewSummary(prev => prev ? { ...prev, totalReviews: prev.totalReviews + 1 } : prev)
        setShowReviewForm(false)
        setReviewForm({ rating: 5, title: '', comment: '' })
      } else {
        alert(data.error || 'Failed to submit review')
      }
    } catch { alert('Failed to submit review') }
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

  const whatsappUrl = getProductInquiryUrl({ name: product.name, ref: product.ref, size: selectedSize, color: selectedColor }, chat)

  const unavailable = product.inStock === false || (isBra && !chosenVariant)
  const remaining = isBra ? chosenVariant?.stockQuantity : product.stockQuantity
  const maxQuantity = remaining == null ? Infinity : Number(remaining)
  const handleAddToCart = () => {
    if (unavailable || quantity > maxQuantity) return
    const image = isBra
      ? (!referenceOnly && getBraViews(product, selectedColor)[0]?.url) || '/images/photo-pending.svg'
      : product.image
    cartStore.addItem({ ...product, image }, quantity, selectedSize, selectedColor)
  }

  const sizes = isBra ? [...new Set(braVariants
    .filter(v => !selectedColor || normalizeBraColor(v.color) === normalizeBraColor(selectedColor))
    .map(v => v.size))].sort(compareSizes) : product.size
    ? [product.size]
    : ['panties', 'shapewear'].includes(categorySlug) ? ['S', 'M', 'L', 'XL', 'XXL'] : []
  const colors = isBra ? [...new Map(braVariants.filter(v => v.color)
    .map(v => [normalizeBraColor(v.color), v.color])).values()] : product.color ? [product.color] : []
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
                {showGallery ? <ProductGallery product={product} color={isBra ? selectedColor : ''}
                  referenceOnly={referenceOnly} key={product.id + ':' + selectedColor} /> : (
                  <ProductImage product={product} alt={product.name}
                    style={{ width: '100%', height: 'min(500px, 65vh)', objectFit: 'contain', borderRadius: '10px', background: 'var(--light-cream)' }} />
                )}
                {/* Stock badge */}
                {unavailable && (
                  <div style={{ position: 'absolute', top: '15px', left: '15px', background: '#dc3545', color: '#fff', padding: '6px 14px', borderRadius: '4px', fontSize: '12px', fontWeight: '600' }}>
                    {isBra && !soldColor && braVariants.length ? 'Select an available size and color' : 'Out of Stock'}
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
                {product.compareAtPrice && product.compareAtPrice > product.price ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                    <span style={{ fontSize: '28px', fontWeight: '600', color: '#c0392b' }}>
                      XCG {product.price}
                    </span>
                    <span style={{ fontSize: '18px', color: 'var(--text-tertiary)', textDecoration: 'line-through' }}>
                      XCG {product.compareAtPrice}
                    </span>
                    <span style={{ background: '#c0392b', color: '#fff', padding: '3px 10px', borderRadius: '4px', fontSize: '13px', fontWeight: '600' }}>
                      -{Math.round((1 - product.price / product.compareAtPrice) * 100)}%
                    </span>
                  </div>
                ) : (
                  <span style={{ fontSize: '28px', fontWeight: '600', color: 'var(--charcoal)' }}>
                    XCG {product.price}
                  </span>
                )}
              </div>
              {product.description && (
                <p style={{ fontSize: '14px', color: 'var(--charcoal)', lineHeight: '1.8', marginBottom: '30px' }}>
                  {product.description}
                </p>
              )}

              {/* Size Selection */}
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
                        onClick={() => isBra ? selectVariant({ size }) : setOtherSize(size)}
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
                        onClick={() => { setOtherColor(color); setQuantity(1) }}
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
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    style={{ width: '40px', height: '40px', border: '1px solid var(--border)', background: 'var(--white)', cursor: 'pointer', fontSize: '18px', borderRadius: '5px' }}
                  >
                    -
                  </button>
                  <span style={{ padding: '0 20px', fontSize: '16px', fontWeight: '500' }}>{quantity}</span>
                  <button
                    disabled={unavailable || quantity >= maxQuantity}
                    onClick={() => setQuantity(Math.min(maxQuantity, quantity + 1))}
                    style={{ width: '40px', height: '40px', border: '1px solid var(--border)', background: 'var(--white)', cursor: 'pointer', fontSize: '18px', borderRadius: '5px' }}
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Action Buttons */}
              <div style={{ display: 'flex', gap: '15px', marginBottom: '30px', flexWrap: 'wrap' }}>
                <button
                  className="btn-shop"
                  style={{ flex: '1 1 200px', opacity: unavailable ? 0.5 : 1 }}
                  onClick={handleAddToCart}
                  disabled={unavailable || quantity > maxQuantity}
                >
                  {unavailable ? 'Out of Stock' : 'Add to Cart'}
                </button>
                {(!isBra || !unavailable) && <a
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
              {(product.volume || product.concentration || product.spf || product.material || product.compression || product.gender || product.fragranceFamily || product.skinType || product.keyIngredients) && (
                <div style={{ marginBottom: '25px', padding: '20px', background: 'var(--cream-bg)', borderRadius: '8px' }}>
                  <h4 style={{ fontSize: '14px', fontWeight: '600', marginBottom: '15px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Specifications</h4>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '13px' }}>
                    {product.volume && <div><span style={{ color: 'var(--text-tertiary)' }}>Volume:</span> {product.volume}</div>}
                    {product.concentration && <div><span style={{ color: 'var(--text-tertiary)' }}>Concentration:</span> {product.concentration}</div>}
                    {product.gender && <div><span style={{ color: 'var(--text-tertiary)' }}>For:</span> {product.gender}</div>}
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
                  <span style={{ fontSize: '13px' }}>Free delivery in eligible zones on orders from XCG <FreeMinimum /></span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
                  <i className="fas fa-undo" style={{ color: 'var(--muted-gold)' }}></i>
                  <span style={{ fontSize: '13px' }}>Easy returns within 7 days</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <i className="fas fa-shield-alt" style={{ color: 'var(--muted-gold)' }}></i>
                  <span style={{ fontSize: '13px' }}>100% authentic Colombian products</span>
                </div>
              </div>
            </div>
          </div>

          {/* Reviews Section */}
          <div style={{ marginTop: '80px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '30px' }}>
              <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: '28px' }}>
                Customer Reviews
                {reviewSummary && reviewSummary.totalReviews > 0 && (
                  <span style={{ fontSize: '16px', fontWeight: '400', color: 'var(--dark-warmth)', marginLeft: '15px' }}>
                    ({reviewSummary.totalReviews} review{reviewSummary.totalReviews !== 1 ? 's' : ''})
                  </span>
                )}
              </h2>
              {isAuthenticated && !showReviewForm && (
                <button onClick={() => setShowReviewForm(true)} className="btn-shop" style={{ padding: '10px 25px', fontSize: '13px' }}>
                  Write a Review
                </button>
              )}
            </div>

            {/* Rating Summary */}
            {reviewSummary && reviewSummary.totalReviews > 0 && (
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

            {/* Review Form */}
            {showReviewForm && (
              <form onSubmit={handleReviewSubmit} style={{ padding: '25px', background: 'var(--cream-bg)', borderRadius: '10px', marginBottom: '30px' }}>
                <h4 style={{ marginBottom: '20px', fontSize: '16px' }}>Your Review</h4>
                <div style={{ marginBottom: '15px' }}>
                  <label style={{ display: 'block', marginBottom: '8px', fontSize: '13px', fontWeight: '600' }}>Rating</label>
                  <div style={{ display: 'flex', gap: '5px' }}>
                    {[1, 2, 3, 4, 5].map(star => (
                      <button key={star} type="button" onClick={() => setReviewForm(f => ({ ...f, rating: star }))}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '28px', color: star <= reviewForm.rating ? 'var(--muted-gold)' : 'var(--border)' }}
                        aria-label={`Rate ${star} star${star > 1 ? 's' : ''}`}
                      >★</button>
                    ))}
                  </div>
                </div>
                <div style={{ marginBottom: '15px' }}>
                  <label style={{ display: 'block', marginBottom: '8px', fontSize: '13px', fontWeight: '600' }}>Title (optional)</label>
                  <input type="text" value={reviewForm.title} onChange={e => setReviewForm(f => ({ ...f, title: e.target.value }))}
                    style={{ width: '100%', padding: '10px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }}
                    placeholder="Summarize your experience" maxLength={200} />
                </div>
                <div style={{ marginBottom: '20px' }}>
                  <label style={{ display: 'block', marginBottom: '8px', fontSize: '13px', fontWeight: '600' }}>Comment (optional)</label>
                  <textarea value={reviewForm.comment} onChange={e => setReviewForm(f => ({ ...f, comment: e.target.value }))}
                    style={{ width: '100%', padding: '10px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px', minHeight: '80px' }}
                    placeholder="Tell others about your experience" maxLength={2000} />
                </div>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button type="submit" className="btn-shop" disabled={reviewSubmitting} style={{ padding: '10px 30px' }}>
                    {reviewSubmitting ? 'Submitting...' : 'Submit Review'}
                  </button>
                  <button type="button" onClick={() => setShowReviewForm(false)} className="btn-outline" style={{ padding: '10px 20px' }}>
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {/* Review List */}
            {reviews.length > 0 ? (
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
                  {isAuthenticated ? 'Be the first to review this product!' : 'Log in to write a review'}
                </p>
              </div>
            )}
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
                      <p className="product-price">XCG {relatedProduct.price}</p>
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
