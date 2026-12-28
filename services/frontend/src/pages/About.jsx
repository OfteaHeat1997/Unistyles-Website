import { useMemo } from 'react'
import { studio } from '../services/homeContent'
import ProductImage from '../components/ProductImage'
import { usePage, useHomepage, useBrands } from '../hooks/useProducts'
import { useStoreContact } from '../hooks/useStoreContact'
import { Link } from 'react-router-dom'
import { getGeneralInquiryUrl } from '../utils/whatsapp'

import { storeBrands } from '../components/storeNavigation'
import './StoreInfo.css'

function About() {
  const { data: page } = usePage('about')
  const { chat } = useStoreContact()
  const { data: home } = useHomepage()
  const { data: brands } = useBrands()
  const media = home?.promoBanner || {}
  // Read only plain headings and paragraphs. Never attach CMS markup to the document.
  const copy = useMemo(() => {
    if (!page?.content) return null
    const template = document.createElement('template')
    template.innerHTML = page.content
    const paragraphs = [...template.content.querySelectorAll('p')].map(p => p.textContent.trim()).filter(Boolean)
    const heading = template.content.querySelector('h2,h3')?.textContent.trim()
    return paragraphs.length ? { heading, paragraphs } : null
  }, [page?.content])
  return (
    <div className="about-page">
      {/* Hero Section */}
      <section className="about-hero" style={media.aboutHero ? { backgroundImage: 'url("' + media.aboutHero + '"), url("/images/LEONISA_HD_01.jpg")' } : undefined}>
        <div className="about-hero-overlay"></div>
        <div className="about-hero-content">
          <span className="about-tagline">UniStyles · Curaçao</span>
          <h1 {...studio('pages', page?.id, 'title')}>{page?.title || 'About UniStyles'}</h1>
          <p {...studio('pages', page?.id, 'excerpt')}>{page?.excerpt || 'Lingerie, beauty and accessories for everyday life in Curaçao.'}</p>
        </div>
      </section>

      {/* Mission Section */}
      <section className="about-mission">
        <div className="about-container">
          <div className="mission-grid">
            <div className="mission-text" {...studio('pages', page?.id, 'content')}>
              <span className="section-label">Our collection</span>
              <h2>{copy?.heading || 'Start with the fit'}</h2>
              {copy ? copy.paragraphs.map((text, i) => <p key={i}>{text}</p>) : <>
              <p>Looking for a familiar bra? Use the reference on its label to find the style, then check the available colours and sizes. Some styles use a band and cup size, while others use letters.</p>
              <p>If you’re unsure, send us the reference and the size you usually wear. We can help you compare your options.</p>
              </>}
            </div>
            <div className="mission-image">
              <ProductImage src={media.aboutImage} artworkFallback="/images/LEONISA_HD_02.jpg" alt="Leonisa lingerie collection" loading="lazy" />
            </div>
          </div>
        </div>
      </section>

      {/* Story Section */}
      <section className="about-story">
        <div className="about-container">
          <div className="story-grid">
            <div className="story-image">
              <ProductImage src={media.aboutJourney} artworkFallback="/images/LEONISA_HD_04.jpg" alt="Leonisa collection" loading="lazy" />
            </div>
            <div className="story-text">
              <span className="section-label">Beauty</span>
              <h2>Find your favourites</h2>
              <p>Browse fragrances, skincare, sunscreen and personal care in one place. For a repeat purchase, check the product name and size on your packaging.</p>
              <p>For help identifying an item, <Link to="/contact" style={{ textDecoration: 'underline' }}>get in touch</Link> with the brand and product name.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Values Section */}
      <section className="about-values">
        <div className="about-container">
          <div className="values-header">
            <span className="section-label">Customer care</span>
            <h2>Shopping with UniStyles</h2>
          </div>
          <div className="values-grid">
            <div className="value-card">
              <div className="value-icon">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
                  <path d="M9 12l2 2 4-4"/>
                </svg>
              </div>
              <h3>Product details</h3>
              <p>Ask us to check a product reference, label or colour before you order.</p>
            </div>
            <div className="value-card">
              <div className="value-icon">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
                </svg>
              </div>
              <h3>Personal assistance</h3>
              <p>Send us a WhatsApp message for help choosing a size or style.</p>
            </div>
            <div className="value-card">
              <div className="value-icon">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <rect x="1" y="3" width="15" height="13" rx="2"/>
                  <path d="M16 8h4l3 3v5a2 2 0 0 1-2 2h-5"/>
                  <circle cx="5.5" cy="18.5" r="2.5"/>
                  <circle cx="18.5" cy="18.5" r="2.5"/>
                </svg>
              </div>
              <h3>Delivery in Curaçao</h3>
              <p>Check <Link to="/shipping">pickup options and delivery rates</Link> for your area.</p>
            </div>
            <div className="value-card">
              <div className="value-icon">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/>
                  <polyline points="16 6 12 2 8 6"/>
                  <line x1="12" y1="2" x2="12" y2="15"/>
                </svg>
              </div>
              <h3>Returns</h3>
              <p>Return eligible items within 7 days of delivery. <Link to="/terms">See conditions and exclusions</Link>.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Brands Section */}
      <section className="about-brands">
        <div className="about-container">
          <div className="brands-header">
            <span className="section-label">Our catalogue</span>
            <h2>Shop by brand</h2>
          </div>
          <div className="about-brands-grid">
            {storeBrands(brands).map(brand => (
              <Link className="about-brand-item" key={brand.id} to={brand.link}>
                <ProductImage product={brand} artworkFallback={brand.legacyImage} alt={brand.name} loading="lazy"
                  style={{width: '100px', maxWidth: '100%', height: '50px', objectFit: 'contain'}} />
                <p>{brand.category}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="about-cta">
        <div className="about-container">
          <div className="cta-box">
            <h2>Need help choosing?</h2>
            <p>Browse our collection or reach out for personalized recommendations</p>
            <div className="cta-buttons">
              <Link to="/bras" className="btn-primary">
                Shop Bras
              </Link>
              <a
                href={getGeneralInquiryUrl(chat)}
                className="btn-secondary"
                target="_blank"
                rel="noopener noreferrer"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
                </svg>
                Chat on WhatsApp
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}

export default About
