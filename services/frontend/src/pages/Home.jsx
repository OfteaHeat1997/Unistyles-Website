import { useStoreContact } from '../hooks/useStoreContact'
import { Link } from 'react-router-dom'
import { studio, inOrder } from '../services/homeContent'
import { useState, useEffect } from 'react'
import { useHomepage, useCategories, useBrands, useAvailableSelection } from '../hooks/useProducts'
import { getGeneralInquiryUrl } from '../utils/whatsapp'
import HeroSlider from '../components/HeroSlider'
import NewReleasesCarousel from '../components/NewReleasesCarousel'
import ProductImage from '../components/ProductImage'

import { storeCategories, storeBrands } from '../components/storeNavigation'
import './StoreHome.css'

function availableProducts(products) {
  const valid = new Map()
  for (const product of products || []) {
    if (!product?.id || !product.name || !(Number(product.price) > 0) || !Number.isFinite(Number(product.price))) continue
    if (product.inStock === false || product.stockQuantity === 0 || !product.image || product.image.endsWith('photo-pending.svg')) continue
    valid.set(product.id, product)
  }
  return [...valid.values()]
}

function ProductSelection({ title, products, id, edit }) {
  const [expanded, setExpanded] = useState(false)
  if (!products.length) return null
  return (
    <section className="products-section" aria-label={title}>
      <div className="container">
        <div className="section-header">
          <h2 {...edit}>{title}</h2>
          {products.length > 4 && (
            <button type="button" className="view-all-link" aria-expanded={expanded} aria-controls={id}
              onClick={() => setExpanded(!expanded)}>
              {expanded ? 'Show less' : 'View all (' + products.length + ')'}
            </button>
          )}
        </div>
        <div id={id} className="products-grid-4">
          {(expanded ? products : products.slice(0, 4)).map(product => (
            <Link to={'/product/' + product.id} className="product-tile" key={product.id}
              {...studio('products', product.id, 'name', 'image', 'price', 'badge')}>
              <div className="product-image">
                <ProductImage product={product} alt="" loading="lazy" />
                {product.badge && <span className="product-badge">{product.badge}</span>}
              </div>
              <div className="product-details">
                <span className="product-brand">{product.brand?.name || (typeof product.brand === 'string' && product.brand)}</span>
                <h3 className="product-name">{product.name}</h3>
                <p className="product-price">XCG {Number(product.price).toFixed(2)}</p>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}

function Home() {
  const { chat } = useStoreContact()
  const { data: homepageData, isLoading, refetch, isFetching } = useHomepage()
  const { data: categories } = useCategories()
  const { data: brands } = useBrands()
  const promo = homepageData?.promoBanner || {}
  const homeEdit = (...fields) => studio('homepage', homepageData?.id, ...fields)
  const menuCategories = storeCategories(categories)
  const pinned = inOrder(categories, homepageData?.featuredCategoryIds || []).slice(0, 8)
  const displayCategories = pinned.length ? storeCategories(pinned) : menuCategories
  useEffect(() => {
    const meta = document.querySelector('meta[name="description"]')
    const description = meta?.content
    if (meta && homepageData?.seoDescription) meta.content = homepageData.seoDescription
    return () => { if (meta) meta.content = description }
  }, [homepageData?.seoDescription])
  const displayBrands = storeBrands(brands)
  const newArrivals = availableProducts(homepageData?.newArrivals)
  const featured = availableProducts(homepageData?.featuredProducts)
  const fallback = useAvailableSelection(!isLoading && !newArrivals.length && !featured.length)
  const arrivalsTitle = promo.arrivalsTitle || 'New Releases'
  const featuredTitle = promo.featuredTitle || 'Featured Products'
  const title = newArrivals.length ? arrivalsTitle : featured.length ? featuredTitle : 'Available now'
  const carouselProducts = (newArrivals.length ? newArrivals : featured.length ? featured : fallback.data || []).slice(0, 7).map(product => ({
    ...product,
    subtitle: product.brand?.name || (typeof product.brand === 'string' ? product.brand : product.categoryName),
    category: product.category?.name || product.categoryName || '',
    link: '/product/' + product.id
  }))

  return (
    <div className="home-page">
      <HeroSlider />
      <NewReleasesCarousel products={carouselProducts} title={title}
        edit={homeEdit('new_arrivals', 'featured_products', 'promo_banner')} />
      {(isLoading || fallback.isLoading) && <p className="store-home-status" role="status">Loading collections…</p>}
      {!isLoading && !fallback.isLoading && !carouselProducts.length && (
        <p className="store-home-status" role="status">
          Browse by category or{' '}
          <button type="button" onClick={() => { refetch(); fallback.refetch() }} disabled={isFetching || fallback.isFetching}>{isFetching || fallback.isFetching ? 'Checking…' : 'try again'}</button>.
        </p>
      )}

      {displayCategories.length > 0 && (
        <section className="shop-by-category">
          <div className="container">
            <h2 className="shop-category-title" {...homeEdit('featured_categories', 'promo_banner')}>{promo.categoriesTitle || 'Shop by Category'}</h2>
            <div className="shop-category-grid">
              {displayCategories.map(category => (
                <Link to={category.link} className="shop-category-card" key={category.slug}
                  {...(category.recordId ? studio('categories', category.recordId, 'name','image','show_in_menu') : {})}>
                  <ProductImage product={category} artworkFallback={category.legacyImage} alt="" loading="lazy" />
                  <span className="shop-category-name">{category.name}</span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <ProductSelection title={arrivalsTitle} edit={homeEdit('new_arrivals', 'promo_banner')} products={newArrivals} id="new-releases" />

      {/* Featured Banner */}
      {promo.enabled !== false && <section className="featured-banner" {...homeEdit('promo_banner')}>
        <div className="banner-content">
          <div className="banner-text">
            <span className="banner-label">{promo.label || 'Featured Brand'}</span>
            <h2>{promo.title || 'LEONISA'}</h2>
            <p>{promo.text || 'Explore Leonisa bras, lingerie and shapewear. Choose a style to see available sizes and colours.'}</p>
            <Link to={promo.buttonLink || '/brand/leonisa'} className="btn-primary">{promo.buttonText || 'Shop Leonisa'}</Link>
          </div>
          <div className="banner-image">
            <ProductImage src={promo.image} artworkFallback="/images/LEONISA_HD_03.jpg" alt={promo.alt || promo.title || 'Leonisa collection'} loading="lazy" />
          </div>
        </div>
      </section>}

      <ProductSelection title={featuredTitle} edit={homeEdit('featured_products', 'promo_banner')} products={featured} id="featured-products" />

      {/* Trust Features */}
      <section className="trust-section">
        <div className="container">
          <div className="trust-grid">
            <div className="trust-item">
              <div className="trust-icon">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <rect x="1" y="3" width="15" height="13" rx="2"/>
                  <path d="M16 8h4l3 3v5a2 2 0 0 1-2 2h-1"/>
                  <circle cx="5.5" cy="18.5" r="2.5"/>
                  <circle cx="18.5" cy="18.5" r="2.5"/>
                </svg>
              </div>
              <div className="trust-text">
                <h4><Link to="/shipping">Local delivery</Link></h4>
                <p>Check fees by area</p>
              </div>
            </div>
            <div className="trust-item">
              <div className="trust-icon">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
                </svg>
              </div>
              <div className="trust-text">
                <h4><Link to="/about">Our brands</Link></h4>
                <p>Explore the collection</p>
              </div>
            </div>
            <div className="trust-item">
              <div className="trust-icon">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>
                </svg>
              </div>
              <div className="trust-text">
                <h4><a href={getGeneralInquiryUrl(chat)} target="_blank" rel="noopener noreferrer">WhatsApp help</a></h4>
                <p>Ask about an item</p>
              </div>
            </div>
            <div className="trust-item">
              <div className="trust-icon">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <polyline points="23 4 23 10 17 10"/>
                  <polyline points="1 20 1 14 7 14"/>
                  <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
                </svg>
              </div>
              <div className="trust-text">
                <h4><Link to="/terms">Returns</Link></h4>
                <p>7 days for eligible items</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Brands Section - Logo Grid */}
      {displayBrands.length > 0 && <section className="brands-section-new">
        <div className="container">
          <div className="section-header centered">
            <h2 data-us-section="Título de marcas" {...homeEdit('promo_banner')}>{promo.brandsTitle || 'Our Brands'}</h2>
          </div>
          <div className="brands-logo-grid">
            {displayBrands.map((brand) => (
              <Link to={brand.link} className="brand-logo-card" key={brand.id}
                {...(brand.recordId ? studio('brands', brand.recordId, 'name','logo','featured') : {})}>
                <div className="brand-logo-wrapper">
                  <ProductImage product={brand} artworkFallback={brand.legacyImage} alt={brand.name} loading="lazy" />
                </div>
                <span className="brand-category-label">{brand.category}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>}

      {/* WhatsApp CTA */}
      <section className="whatsapp-section">
        <div className="container">
          <div className="whatsapp-cta">
            <div className="whatsapp-icon">
              <svg width="40" height="40" viewBox="0 0 24 24" fill="currentColor">
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
              </svg>
            </div>
            <div className="whatsapp-text">
              <h3>Need Help Ordering?</h3>
              <p>Chat with us on WhatsApp for personal assistance</p>
            </div>
            <a
              href={getGeneralInquiryUrl(chat)}
              className="btn-whatsapp"
              target="_blank"
              rel="noopener noreferrer"
            >
              Chat Now
            </a>
          </div>
        </div>
      </section>
    </div>
  )
}

export default Home
