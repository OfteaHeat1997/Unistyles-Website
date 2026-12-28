import { useStoreContact } from '../hooks/useStoreContact'
import { useState, useEffect, useRef } from 'react'
import { Link, NavLink, useNavigate, useLocation } from 'react-router-dom'
import { cartStore } from '../stores/cartStore'
import ProductImage from './ProductImage'
import { useCategories, useBrands, useHomepage } from '../hooks/useProducts'
import { useAuth } from '../contexts/AuthContext'
import CartSidebar from './CartSidebar'
import AnimatedLogo from './AnimatedLogo'
import { getGeneralInquiryUrl } from '../utils/whatsapp'
import { storeCategories, storeBrands } from './storeNavigation'
import './StoreHeader.css'

function MenuLinks({ links }) {
  return links.map(({ link, name }) => <li key={link}><Link to={link}>{name}</Link></li>)
}

function Header() {
  const { chat } = useStoreContact()
  const [menuOpen, setMenuOpen] = useState(false)
  const [cartOpen, setCartOpen] = useState(false)
  const [cartCount, setCartCount] = useState(cartStore.getItemCount())
  const [activeMenu, setActiveMenu] = useState(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const header = useRef(null)
  const hovered = useRef(null)
  const mobileToggle = useRef(null)
  const searchTrigger = useRef(null)
  const navigate = useNavigate()
  const location = useLocation()
  const { isAuthenticated } = useAuth()
  const { data } = useCategories()
  const { data: cmsBrands } = useBrands()
  const { data: homepage } = useHomepage()
  const brands = storeBrands(cmsBrands)
  const promotion = homepage?.promoBanner
  const categories = storeCategories(data)
  const accessories = categories.find(c => c.group === 'Accessories')
  const groups = ['Lingerie', 'Beauty'].map(name => {
    const items = categories.filter(c => c.group === name)
    const extras = name === 'Lingerie'
      ? [{link: '/brand/leonisa', name: 'Leonisa'}, {link: '/faq', name: 'Sizing & ordering help'}]
      : []
    return { name, items, extras }
  }).filter(group => group.items.length)

  useEffect(() => {
    setMenuOpen(false)
    setActiveMenu(null)
    setSearchOpen(false)
    setSearchQuery('')
  }, [location.key])

  useEffect(() => cartStore.subscribe(() => setCartCount(cartStore.getItemCount())), [])

  useEffect(() => {
    if (!activeMenu && !menuOpen && !searchOpen) return
    const dismissOutside = event => {
      if (!event.target.closest('.main-header .has-dropdown')) setActiveMenu(null)
      if (!event.target.closest('#mobile-menu, .main-header .mobile-toggle')) setMenuOpen(false)
      if (!event.target.closest('.main-header .store-search')) setSearchOpen(false)
    }
    const escape = event => {
      if (event.key !== 'Escape') return
      if (menuOpen) mobileToggle.current?.focus()
      if (searchOpen) searchTrigger.current?.focus()
      if (activeMenu) header.current?.querySelector('[aria-expanded="true"].nav-link')?.focus()
      setActiveMenu(null)
      setMenuOpen(false)
      setSearchOpen(false)
    }
    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('focusin', dismissOutside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('focusin', dismissOutside)
      document.removeEventListener('keydown', escape)
    }
  }, [activeMenu, menuOpen, searchOpen])

  function submitSearch(event) {
    event.preventDefault()
    const query = searchQuery.trim()
    if (query.length < 2) {
      const field = event.currentTarget.elements.q
      field.setCustomValidity('Enter at least two characters.')
      field.reportValidity()
      return
    }
    navigate('/search?q=' + encodeURIComponent(query))
  }

  return (
    <>
      <div className="announcement-bar">
        <p><Link to="/shipping">Curaçao · Pickup and delivery options</Link></p>
      </div>
      <header className="main-header" ref={header}>
        <div className="header-inner">
          <Link to="/" className="logo" aria-label="UniStyles home"><AnimatedLogo /></Link>
          <nav className="main-nav" aria-label="Main navigation">
            <ul className="nav-list">
              <li><NavLink to="/">Home</NavLink></li>
              {groups.map(({name, items, extras}) => (
                <li className="has-dropdown" key={name}
                  onPointerEnter={event => {
                    if (event.pointerType === 'mouse' && !header.current.contains(document.activeElement)) {
                      hovered.current = name
                      setActiveMenu(name)
                    }
                  }}
                  onPointerLeave={event => {
                    if (event.pointerType === 'mouse' && !event.currentTarget.contains(document.activeElement)) setActiveMenu(null)
                  }}
                  onBlur={event => {
                    if (!event.currentTarget.contains(event.relatedTarget)) setActiveMenu(null)
                  }}>
                  <button type="button" className="nav-link" aria-expanded={activeMenu === name}
                    aria-controls={'nav-' + name} onClick={event => {
                      const openedByHover = event.detail && hovered.current === name
                      hovered.current = null
                      setActiveMenu(activeMenu === name && !openedByHover ? null : name)
                    }}>
                    {name}
                    <svg width="10" height="6" viewBox="0 0 10 6" fill="none" aria-hidden="true">
                      <path d="M1 1L5 5L9 1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  </button>
                  <div id={'nav-' + name} className={activeMenu === name ? 'mega-menu active' : 'mega-menu'} hidden={activeMenu !== name}>
                    <div className="mega-menu-inner">
                      <div className="mega-col">
                        <h4>Shop by Category</h4>
                        <ul><MenuLinks links={items} /></ul>
                      </div>
                      {extras.length > 0 && <div className="mega-col">
                        <h4>Explore</h4>
                        <ul><MenuLinks links={extras} /></ul>
                      </div>}
                      {name === 'Lingerie' ? (promotion?.enabled !== false &&
                        <div className="mega-col mega-featured">
                          <Link className="mega-brand-card" to={promotion?.buttonLink || '/brand/leonisa'}>
                            <ProductImage src={promotion?.menuImage} artworkFallback="/images/LEONISA_HD_07.jpg" alt="" loading="lazy" />
                            <div className="mega-brand-info"><span>{promotion?.label || 'Featured Brand'}</span><strong>{promotion?.title || 'LEONISA'}</strong></div>
                          </Link>
                        </div>
                      ) : (
                        <div className="mega-col">
                          <h4>Brands</h4>
                          <ul><MenuLinks links={brands.filter(b => b.id !== 'leonisa')} /></ul>
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              ))}
              {accessories && <li><NavLink to={accessories.link}>{accessories.name}</NavLink></li>}
              <li><NavLink to="/about">About</NavLink></li>
            </ul>
          </nav>
          <div className="header-actions">
            <div className="store-search">
              <button type="button" ref={searchTrigger} className="action-icon" aria-label="Search"
                aria-expanded={searchOpen} aria-controls="header-search" onClick={() => setSearchOpen(!searchOpen)}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                </svg>
              </button>
              <form id="header-search" role="search" hidden={!searchOpen} onSubmit={submitSearch}>
                {searchOpen && <input autoFocus type="search" name="q" required minLength={2} maxLength={150}
                  value={searchQuery} aria-label="Search products" placeholder="Search products"
                  onChange={event => {event.target.setCustomValidity(''); setSearchQuery(event.target.value)}} />}
                <button type="submit">Search</button>
                <button type="button" aria-label="Close search" onClick={() => {
                  setSearchOpen(false)
                  setSearchQuery('')
                  searchTrigger.current?.focus()
                }}>×</button>
              </form>
            </div>

            <Link to={isAuthenticated ? '/profile' : '/login'} className="action-icon" aria-label="Account">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
                  <circle cx="12" cy="7" r="4"/>
                </svg>
            </Link>

            <a
              href={getGeneralInquiryUrl(chat)}
              className="action-icon whatsapp"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="WhatsApp"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
              </svg>
            </a>

            <button
              className="action-icon cart-icon"
              onClick={() => setCartOpen(true)}
              aria-label={cartCount ? `Cart, ${cartCount} ${cartCount === 1 ? 'item' : 'items'}` : 'Cart'}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/>
                <line x1="3" y1="6" x2="21" y2="6"/>
                <path d="M16 10a4 4 0 0 1-8 0"/>
              </svg>
              {cartCount > 0 && <span className="cart-badge">{cartCount}</span>}
            </button>

            {/* Mobile Menu Toggle */}
            <button
              className={`mobile-toggle ${menuOpen ? 'active' : ''}`}
              ref={mobileToggle}
              onClick={() => setMenuOpen(!menuOpen)}
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
            >
              <span></span>
              <span></span>
              <span></span>
            </button>
          </div>
        </div>

        <div id="mobile-menu" className={menuOpen ? 'mobile-menu active' : 'mobile-menu'} hidden={!menuOpen}>
          <nav className="mobile-nav" aria-label="Mobile navigation">
            <Link to="/">Home</Link>
            {groups.map(({name, items, extras}) => (
              <div className="mobile-group" key={name}>
                <span className="mobile-group-title">{name}</span>
                {[...items, ...extras].map(item => <Link key={item.link} to={item.link}>{item.name}</Link>)}
              </div>
            ))}
            {accessories && <Link to={accessories.link}>Accessories</Link>}
            <details className="mobile-group">
              <summary className="mobile-group-title">Shop by brand</summary>
              {brands.map(brand => <Link key={brand.id} to={brand.link}>{brand.name}</Link>)}
            </details>
            <Link to="/about">About Us</Link>
            <Link to="/contact">Contact Us</Link>
            <Link to="/shipping">Shipping & Delivery</Link>
          </nav>
        </div>
      </header>
      <CartSidebar isOpen={cartOpen} onClose={() => setCartOpen(false)} />
    </>
  )
}

export default Header
