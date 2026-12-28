import ProductImage from '../components/ProductImage'
import { Link, useSearchParams } from 'react-router-dom'
import { useState, useMemo } from 'react'
import { useProductsByCategory, useCategory } from '../hooks/useProducts'
import QuickViewModal from '../components/QuickViewModal'
import { normalizeBraColor } from '../utils/braFilters'
import { braStyle } from '../data/braStyles'
import { braCard, braListing, groupLabel, readBraFilters, writeBraFilters } from './braListing'
import './BraFilters.css'

// Map breadcrumb names to their first category link
const breadcrumbLinks = {
  'Lingerie': '/bras',
  'Beauty': '/perfume',
  'Accessories': '/accesorios'
}

const values = field => String(field || '').split(/[,;|]/).map(s => s.trim()).filter(Boolean)
const distinct = (products, field) => [...new Set(products.flatMap(p => values(p[field])))].sort()

function Newsletter() {
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const subscribe = async event => {
    event.preventDefault()
    const form = event.currentTarget
    const email = new FormData(form).get('email').trim()
    setBusy(true)
    setMessage('')
    try {
      const res = await fetch('/api/newsletter/subscribe', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email })
      })
      const data = await res.json()
      if (!res.ok || !data.message) throw new Error()
      setMessage(data.message)
      form.reset()
    } catch { setMessage('We could not confirm your subscription. Please try again later.') }
    finally { setBusy(false) }
  }
  return <section className="newsletter">
    <h3>New arrivals and store news</h3>
    <form className="newsletter-form" onSubmit={subscribe}>
      <input type="email" name="email" aria-label="Email for store news" autoComplete="email" required placeholder="Your email address" />
      <button type="submit" disabled={busy}>{busy ? 'Subscribing…' : 'Subscribe'}</button>
    </form>
    <p role="status">{message}</p>
  </section>
}

// Wishlist persistence via localStorage
function getStoredWishlist() {
  try {
    return JSON.parse(localStorage.getItem('unistyles_wishlist') || '[]')
  } catch { return [] }
}
function saveWishlist(items) {
  localStorage.setItem('unistyles_wishlist', JSON.stringify(items))
}

function Category({ category }) {
  // Category routes reuse this component. Never carry a bra selection into a different category.
  return <CategoryListing key={category} category={category} />
}

const none = []
const brandOf = product => typeof product.brand === 'object' ? product.brand?.name : product.brand

function CategoryListing({ category }) {
  const isBras = category === 'bras'
  // Bras keep the extra filters folded. Other garments fold them only on small screens.
  const [extraOpen] = useState(() => !isBras && window.matchMedia('(min-width: 851px)').matches)
  const [params, setParams] = useSearchParams()
  const [view, setView] = useState('grid')
  const filters = useMemo(() => readBraFilters(params), [params])
  const {
    reference = '', group = '', size: braSize = '', color: braColor = '',
    brand: selectedBrands = none, style: selectedStyles = none,
    min: priceMin = '', max: priceMax = '', sort: sortBy = 'bestselling', show: visibleCount = 9
  } = filters

  function applyFilters(next) {
    setParams(writeBraFilters(params, next), { replace: true, preventScrollReset: true })
  }
  function updateFilters(changes) {
    applyFilters({ ...filters, show: 9, ...changes })
  }
  const [quickViewProduct, setQuickViewProduct] = useState(null)
  const [wishlist, setWishlist] = useState(getStoredWishlist)

  // Fetch the complete category before applying local filters.
  const categoryQuery = useCategory(category)
  const productsQuery = useProductsByCategory(category)
  const categoryData = categoryQuery.data
  const productsData = productsQuery.data

  // Build data structure similar to old format for compatibility
  const data = useMemo(() => {
    const products = productsData?.products || []
    return {
      title: categoryData?.name || ({bras:'Bras', panties:'Panties', shapewear:'Shapewear'})[category],
      description: categoryData?.description,
      breadcrumb: categoryData?.breadcrumb,
      filterType: categoryData?.filterType,
      filters: categoryData?.filters || ['All'],
      products: isBras ? products.map(p => ({ ...p, style: braStyle(p) })) : products
    }
  }, [categoryData, productsData, category, isBras])

  const styleOptions = distinct(data.products, 'style')
  const colorOptions = distinct(data.products, 'color')
  const sizeOptions = distinct(data.products, 'size')
  const toggleWishlist = (e, productId) => {
    e.preventDefault()
    e.stopPropagation()
    setWishlist(prev => {
      const next = prev.includes(productId)
        ? prev.filter(id => id !== productId)
        : [...prev, productId]
      saveWishlist(next)
      return next
    })
  }

  function toggleOption(key, value) {
    const selected = filters[key] || []
    updateFilters({ [key]: selected.includes(value) ? selected.filter(v => v !== value) : [...selected, value] })
  }

  function clearFilters() {
    applyFilters({})
  }
  const appliedFilters = [
    reference && ['Ref. ' + reference, { reference: '' }],
    group && [groupLabel(group), { group: '' }],
    braSize && ['Size ' + braSize, { size: '' }],
    braColor && [braColor, { color: '' }],
    ...selectedStyles.map(v => [v, { style: selectedStyles.filter(s => s !== v) }]),
    ...selectedBrands.map(v => [v, { brand: selectedBrands.filter(b => b !== v) }]),
    priceMin !== '' && ['From XCG ' + priceMin, { min: '' }],
    priceMax !== '' && ['Up to XCG ' + priceMax, { max: '' }]
  ].filter(Boolean)
  const sortedProducts = useMemo(() => {
    let products = data.products
    if (!isBras) {
      const query = reference.trim().toLowerCase()
      products = products.filter(p => (!query || [p.name,p.ref,p.style].some(v => v?.toLowerCase().includes(query))) &&
        (!braColor || values(p.color).includes(braColor)) && (!braSize || values(p.size).includes(braSize)))
    }
    if (selectedStyles.length) products = products.filter(p => selectedStyles.some(style => values(p.style).includes(style)))
    // Apply price range filter
    if (priceMin !== '') {
      const min = parseFloat(priceMin)
      if (!isNaN(min)) products = products.filter(p => parseFloat(p.price) >= min)
    }
    if (priceMax !== '') {
      const max = parseFloat(priceMax)
      if (!isNaN(max)) products = products.filter(p => parseFloat(p.price) <= max)
    }

    // Apply sort
    const sorted = [...products]
    switch (sortBy) {
      case 'price-low':
        sorted.sort((a, b) => parseFloat(a.price) - parseFloat(b.price))
        break
      case 'price-high':
        sorted.sort((a, b) => parseFloat(b.price) - parseFloat(a.price))
        break
      default:
        break
    }

    return sorted
  }, [data.products, isBras, reference, sortBy, braColor, braSize, selectedStyles, priceMin, priceMax])

  const byBrand = selectedBrands.length ? sortedProducts.filter(p => selectedBrands.includes(brandOf(p))) : sortedProducts
  const braResults = useMemo(() => isBras
    ? braListing(byBrand, filters)
    : null, [isBras, byBrand, filters])
  const filteredProducts = braResults?.products ?? byBrand
  // Counts include the other filters, even for brands that aren't selected.
  const brandChoices = !isBras ? sortedProducts : selectedBrands.length
    ? braListing(sortedProducts, filters).products : filteredProducts

  // Visible products (for load more)
  const visibleProducts = filteredProducts.slice(0, visibleCount)
  const hasMore = visibleCount < filteredProducts.length

  const isLoading = categoryQuery.isLoading || productsQuery.isLoading
  const loadFailed = productsQuery.isError && !productsData

  return (
    <>
      {/* Breadcrumb */}
      <nav className="breadcrumb">
        <div className="breadcrumb-content">
          <Link to="/">Home</Link>
          <span>/</span>
          {breadcrumbLinks[data.breadcrumb] ? (
            <Link to={breadcrumbLinks[data.breadcrumb]}>{data.breadcrumb}</Link>
          ) : (
            <span>{data.breadcrumb}</span>
          )}
          <span>/</span>
          <span style={{ color: 'var(--charcoal)' }}>{data.title}</span>
        </div>
      </nav>

      <h1 className="collection-heading">{data.title}</h1>
      {data.description && <p className="collection-description" style={{ maxWidth: 720, margin: '0 auto 24px', textAlign: 'center', padding: '0 20px' }}>{data.description}</p>}
      {!isBras && <details className="collection-help">
        <summary>Find your fit</summary>
        <p>Check the size on a similar garment and compare it with the sizes on the product page.
          If no size is listed, <Link to="/contact">ask us about the reference</Link> before ordering.</p>
      </details>}
      <div className={'page-container garment-catalog ' + (isBras ? 'bra-catalog' : '')}>
        {/* Sidebar Filters */}
        <aside className="sidebar">
          <div className="sidebar-header">
            <h3>Filter By</h3>
            <button className="clear-filters" onClick={clearFilters}>Clear All</button>
          </div>

          {isBras ? (
            <>
            <div className="bra-filters">
              <label>
                Reference
                <input
                  type="search"
                  placeholder="e.g. 011654 C"
                  autoComplete="off"
                  spellCheck={false}
                  value={reference}
                  onChange={event => updateFilters({ reference: event.target.value })}
                />
              </label>
              <label>
                Cup or sizing
                <select
                  value={group}
                  onChange={event => updateFilters({ group: event.target.value, size: '' })}
                >
                  <option value="">All types</option>
                  {group && !braResults.groups.some(([key]) => key === group) && (
                    <option disabled value={group}>{groupLabel(group)} (0)</option>
                  )}
                  {braResults.groups.map(([key, count]) => (
                    <option key={key} value={key}>{groupLabel(key)} ({count})</option>
                  ))}
                </select>
              </label>
              <label>
                Size
                <select
                  value={braSize}
                  onChange={event => updateFilters({ size: event.target.value })}
                >
                  <option value="">All sizes</option>
                  {braSize && !braResults.sizes.some(([size]) => size === braSize) && (
                    <option disabled value={braSize}>{braSize} (0)</option>
                  )}
                  {braResults.sizes.map(([size, count]) => (
                    <option key={size} value={size}>{size} ({count})</option>
                  ))}
                </select>
              </label>
              <label>
                Color
                <select
                  value={braColor}
                  onChange={event => updateFilters({ color: event.target.value })}
                >
                  <option value="">All colors</option>
                  {braColor && !braResults.colors.some(({ name }) => normalizeBraColor(name) === normalizeBraColor(braColor)) && (
                    <option disabled value={braColor}>{braColor} (0)</option>
                  )}
                  {braResults.colors.map(({ name, count }) => (
                    <option key={name} value={normalizeBraColor(name) === normalizeBraColor(braColor) ? braColor : name}>
                      {name} ({count})
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <details className="bra-sizing-help">
              <summary>How to read your size</summary>
              <p><strong>Band and cup</strong> · In 36B, 36 is the band and B is the cup. Choose the full size on your label.</p>
              <p><strong>Letter sizes</strong> · For a label like M or XL, select Letter sizes. The fit varies by model, so there is no single conversion.</p>
            </details>
            </>
          ) : (
            <div className="bra-filters">
              <label>Product or reference<input type="search" value={reference} onChange={e => updateFilters({ reference: e.target.value })} /></label>
              {sizeOptions.length > 0 && <label>Size<select value={braSize} onChange={e => updateFilters({ size: e.target.value })}>
                <option value="">All sizes</option>{sizeOptions.map(v => <option key={v}>{v}</option>)}
              </select></label>}
              {colorOptions.length > 0 && <label>Color<select value={braColor} onChange={e => updateFilters({ color: e.target.value })}>
                <option value="">All colors</option>{colorOptions.map(v => <option key={v}>{v}</option>)}
              </select></label>}
            </div>
          )}
          <details className="extra-filters" open={extraOpen}>
            <summary>More filters{selectedBrands.length || selectedStyles.length || priceMin || priceMax ? ' •' : ''}</summary>
            {styleOptions.length > 0 && <div className="filter-group"><h4>Style</h4>
              {styleOptions.map(style => <label className="filter-option" key={style}>
                <input type="checkbox" checked={selectedStyles.includes(style)} onChange={() => toggleOption('style', style)} />
                {style}
              </label>)}
            </div>}
          {/* Brand Filter */}
          <div className="filter-group">
            <h4>Brand</h4>
            <div className="filter-options">
              {[...new Set(data.products.map(brandOf).filter(Boolean))].map(brandName => (
                <div className="filter-option" key={brandName}>
                  <input
                    type="checkbox"
                    id={`brand-${brandName}`}
                    checked={selectedBrands.includes(brandName)}
                    onChange={() => toggleOption('brand', brandName)}
                  />
                  <label htmlFor={`brand-${brandName}`}>{brandName}</label>
                  <span className="count">({brandChoices.filter(p => brandOf(p) === brandName).length})</span>
                </div>
              ))}
            </div>
          </div>

          {/* Price Filter */}
          <div className="filter-group">
            <h4>Price (XCG)</h4>
            <div className="price-range">
              <div className="price-inputs">
                <input
                  type="number"
                  value={priceMin}
                  onChange={(e) => updateFilters({ min: e.target.value })}
                  placeholder="Min" aria-label="Minimum price" step="0.01"
                  min="0"
                  style={{ width: '80px' }}
                />
                <span>-</span>
                <input
                  type="number"
                  value={priceMax}
                  onChange={(e) => updateFilters({ max: e.target.value })}
                  placeholder="Max" aria-label="Maximum price" step="0.01"
                  min="0"
                  style={{ width: '80px' }}
                />
              </div>
              {priceMin || priceMax ? (
                <button
                  className="clear-filters"
                  style={{ fontSize: '11px', marginTop: '8px' }}
                  onClick={() => updateFilters({ min: '', max: '' })}
                >
                  Clear price filter
                </button>
              ) : null}
            </div>
          </div>
          </details>
        </aside>

        <section className="main-content" aria-label="Products">
          <div className="results-header">
            <div className="results-count" aria-live="polite">
              {isLoading ? 'Loading products…' : loadFailed ? (
                <>Unable to load products. <button className="clear-filters" onClick={() => productsQuery.refetch()}>Try again</button></>
              ) : (
                <><span className="count-number">{filteredProducts.length}</span> {filteredProducts.length === 1 ? 'product' : 'products'} found</>
              )}
              {priceMin && priceMax && Number(priceMin) > Number(priceMax) && <p role="alert">Minimum price exceeds maximum price.</p>}
            </div>
            <div className="view-sort-controls">
              <div className="view-toggle">
                {['grid','list'].map(option => <button key={option} className={'view-btn ' + (view === option ? 'active' : '')}
                  aria-label={option === 'grid' ? 'Grid View' : 'List View'} aria-pressed={view === option} onClick={() => setView(option)}>
                  <i className={option === 'grid' ? 'fas fa-th' : 'fas fa-list'} aria-hidden="true" />
                </button>)}
              </div>
              <div className="sort-dropdown">
                <label htmlFor="sort">Sort By:</label>
                <select id="sort" value={sortBy} onChange={e => updateFilters({sort:e.target.value})}>
                  <option value="bestselling">Featured order</option>
                  <option value="price-low">Price: Low to High</option>
                  <option value="price-high">Price: High to Low</option>
                </select>
              </div>
            </div>
          </div>
          {appliedFilters.length > 0 && <div className="applied-filters" role="group" aria-label="Applied filters">
            {appliedFilters.map(([label, change]) => <button type="button" key={label} aria-label={'Remove filter ' + label}
              onClick={() => updateFilters(change)}>{label} <span aria-hidden="true">×</span></button>)}
            <button type="button" className="clear-filters" onClick={clearFilters}>Clear All</button>
          </div>}
          {!isLoading && !loadFailed && !filteredProducts.length && <p className="bra-no-results">
            No products match these filters. <button className="clear-filters" onClick={clearFilters}>Clear All</button>
          </p>}
          <div className={'products-grid ' + (view === 'list' ? 'garment-list' : '')}>
            {visibleProducts.map((product) => {
              const hasDiscount = product.compareAtPrice && parseFloat(product.compareAtPrice) > parseFloat(product.price)
              const discountPercent = hasDiscount
                ? Math.round((1 - parseFloat(product.price) / parseFloat(product.compareAtPrice)) * 100)
                : 0
              const card = isBras ? braCard(product, filters) : null
              const productLink = card?.link ?? `/product/${product.id}`
              const quantity = card?.quantity ?? product.stockQuantity
              const isWishlisted = wishlist.includes(product.id)

              return (
                <div className="product-card-wrapper" key={product.id}>
                  <article className="product-card">
                    <div className="product-image">
                      {/* A missing color photo must never fall back to another color's cover. */}
                      <Link to={productLink}><ProductImage product={isBras ? undefined : product} src={card?.preview}
                        alt={card?.color && !card.preview ? `Photo pending for ${card.color}` : product.name} /></Link>

                      {/* Badges */}
                      <div className="badge-stack">
                        {product.badge === 'New' && (
                          <span className="product-badge new">New</span>
                        )}
                        {product.badge === 'Bestseller' && (
                          <span className="product-badge bestseller">Bestseller</span>
                        )}
                        {hasDiscount && (
                          <span className="product-badge sale">-{discountPercent}%</span>
                        )}
                      </div>
                      <button className={'wishlist-btn ' + (isWishlisted ? 'active' : '')}
                        onClick={e => toggleWishlist(e, product.id)} aria-pressed={isWishlisted}
                        aria-label={isWishlisted ? 'Remove from wishlist' : 'Add to wishlist'}>
                        <i className={isWishlisted ? 'fas fa-heart' : 'far fa-heart'} />
                      </button>
                      <div className="product-actions-overlay">
                        {isBras ? <Link className="quick-view-btn" to={productLink}>View details</Link> :
                          <button type="button" className="quick-view-btn" onClick={() => setQuickViewProduct(product)}>Quick View</button>}
                        {product.inStock && (!isBras || quantity > 0) && <Link className="quick-add-btn" to={productLink}>Select size</Link>}
                      </div>
                    </div>
                    <Link to={productLink} className="product-info">
                      {isBras && <>
                        {card.referenceOnly && <p className="bra-reference-note">Reference photo · Color may vary</p>}
                        {card.color && <p className="bra-card-color">{card.color}{card.colorCount > 1 && <span> +{card.colorCount - 1} more</span>}</p>}
                        {!!card.sizes.length && <p className="bra-card-sizes">{card.sizes.join(' · ')}</p>}
                      </>}
                      {brandOf(product) && <p className="product-brand">{brandOf(product)}</p>}

                      {/* Product Name */}
                      <h3 className="product-name">{product.name}</h3>

                      {/* Price */}
                      <div className="product-price-row">
                        {hasDiscount && (
                          <span className="price-original">XCG {product.compareAtPrice}</span>
                        )}
                        <span className={`product-price ${hasDiscount ? 'sale' : ''}`}>
                          XCG {product.price}
                        </span>
                      </div>

                      {/* Stock status */}
                      {(product.inStock === false || (isBras && !quantity)) && (
                        <div style={{ fontSize: '12px', color: '#dc3545', fontWeight: '600', marginTop: '4px' }}>Out of Stock</div>
                      )}
                      {quantity > 0 && quantity <= 5 && product.inStock !== false && (
                        <div style={{ fontSize: '12px', color: '#e67e22', marginTop: '4px' }}>Only {quantity} left</div>
                      )}
                    </Link>
                  </article>
                </div>
              )
            })}
          </div>

          {/* Load More */}
          {hasMore && (
            <div className="load-more-container">
              <button
                className="load-more-btn"
                onClick={() => updateFilters({ show: visibleCount + 9 })}
              >
                Load More Products
                <span className="load-more-count">
                  ({filteredProducts.length - visibleCount} remaining)
                </span>
              </button>
            </div>
          )}

          {/* Results Summary */}
          <div className="results-summary" hidden={isLoading || loadFailed}>
            Showing {visibleProducts.length} of {filteredProducts.length} {filteredProducts.length === 1 ? 'product' : 'products'}
          </div>
          <p className="collection-links"><Link to="/shipping">Delivery by area</Link> · <Link to="/terms">Returns and conditions</Link> · <Link to="/contact">Get size advice</Link></p>
        </section>
      </div>
      <Newsletter />
      <QuickViewModal product={quickViewProduct} isOpen={!!quickViewProduct} onClose={() => setQuickViewProduct(null)} />
    </>
  )
}
export default Category
