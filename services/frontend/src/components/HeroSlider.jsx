import { useState, useEffect, useRef, useMemo } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { studio } from '../services/homeContent'
import { useHomepage, useBusinessSettings } from '../hooks/useProducts'
import { CATEGORIES, BRANDS } from '../config'
import ProductImage from './ProductImage'

const defaultSlides = [
  {
    id: 'bras', type: 'image', src: '/images/hero-bra.jpg',
    title: ['Everyday', 'Comfort'], subtitle: 'Find your favourite bra by size and colour',
    cta: { text: 'Shop Bras', link: '/bras' }
  },
  {
    id: 'accessories', type: 'image', src: '/images/cat-accesorios.jpg',
    title: ['Finishing', 'Touches'], subtitle: 'Explore the accessories collection',
    cta: { text: 'Shop Accessories', link: '/accesorios' }
  },
  {
    id: 'leonisa', type: 'image', src: '/images/LEONISA_HD_04.jpg',
    title: ['Discover', 'Leonisa'], subtitle: 'Explore lingerie and shapewear',
    cta: { text: 'Shop Leonisa', link: '/brand/leonisa' }
  }
]

const sideMenuItems = [
  { label: 'Bras', link: '/bras' },
  { label: 'Shapewear', link: '/shapewear' },
  { label: 'Fragrances', link: '/perfume' },
  { label: 'Contact', link: '/contact' }
]

const campaignPages = new Set([
  ...CATEGORIES.map(c => '/' + c.slug), ...BRANDS.map(b => '/brand/' + b.id),
  '/colonias', '/about', '/contact', '/shipping', '/faq', '/search'
])

function campaignLink(value) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return null
  const path = value.split(/[?#]/)[0].replace(/\/$/, '')
  return campaignPages.has(path) || /^\/product\/[\w-]+$/.test(path) ? value : null
}

function HeroSlider() {
  const { data: homepageData } = useHomepage()
  const { data: business } = useBusinessSettings()
  const reducedMotion = useReducedMotion()
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(() => !!reducedMotion || (typeof document !== 'undefined' && document.documentElement.hasAttribute('data-us-studio')))
  const [hovering, setHovering] = useState(false)
  const [direction, setDirection] = useState(1)
  const [failedMedia, setFailedMedia] = useState([])
  const touch = useRef(null)
  const video = useRef(null)
  const timer = useRef({})

  const slides = useMemo(() => {
    const published = (homepageData?.heroSlides || []).flatMap((item, i) => {
      const src = item?.image || item?.legacyImage
      if (typeof src !== 'string' || !src.trim() || failedMedia.includes(src) || !item.title) return []
      const link = campaignLink(item.buttonLink)
      return [{
        id: item.id || i + 1,
        type: String(item.type || '').toLowerCase().startsWith('video') || /\.(mp4|webm|mov)([?#]|$)/i.test(src) ? 'video' : 'image',
        src, poster: item.poster, alt: item.alt, title: [item.title, item.titleLine2 || ''], subtitle: item.subtitle || '',
        cta: link ? { text: item.buttonText || 'Explore', link } : null,
        order: Number(item.sortOrder) || 0
      }]
    })
    return published.length ? published.sort((a, b) => a.order - b.order) : defaultSlides
  }, [homepageData, failedMedia])

  const totalSlides = slides.length
  const currentSlide = index % totalSlides
  const slide = slides[currentSlide]
  const stopped = paused || hovering
  const duration = slide.type === 'video' ? 8000 : 6000
  const key = slide.id + '-' + slide.src

  function goToSlide(target) {
    setDirection(target > currentSlide ? 1 : -1)
    setIndex((target + totalSlides) % totalSlides)
  }

  const nextSlide = () => goToSlide(currentSlide + 1)
  const prevSlide = () => goToSlide(currentSlide - 1)
  const failMedia = () => setFailedMedia(previous => previous.includes(slide.src) ? previous : [...previous, slide.src])

  useEffect(() => {
    if (reducedMotion) setPaused(true)
  }, [reducedMotion])

  useEffect(() => {
    if (timer.current.key !== key) timer.current = { key, remaining: duration }
    if (stopped || totalSlides < 2) return
    const start = performance.now()
    const timeout = setTimeout(() => {
      setDirection(1)
      setIndex((currentSlide + 1) % totalSlides)
    }, timer.current.remaining)
    return () => {
      clearTimeout(timeout)
      timer.current.remaining = Math.max(0, timer.current.remaining - (performance.now() - start))
    }
  }, [currentSlide, key, totalSlides, stopped, duration])

  useEffect(() => {
    if (!video.current) return
    if (stopped) video.current.pause()
    else video.current.play().catch(() => setPaused(true))
  }, [stopped, key])

  function finishSwipe(event) {
    if (!touch.current) return
    const end = event.changedTouches[0]
    const dx = end.clientX - touch.current.clientX
    const dy = end.clientY - touch.current.clientY
    touch.current = null
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
      if (dx > 0) prevSlide()
      else nextSlide()
    }
  }

  const formatNumber = (num) => String(num).padStart(2, '0')

  // Animation variants
  const slideVariants = {
    enter: (dir) => ({ opacity: 0, filter: 'blur(10px)', scale: dir > 0 ? 1.1 : 0.9 }),
    center: {
      opacity: 1, filter: 'blur(0px)', scale: 1,
      transition: { duration: 0.8, ease: [0.4, 0, 0.2, 1] }
    },
    exit: (dir) => ({
      opacity: 0, filter: 'blur(10px)', scale: dir > 0 ? 0.9 : 1.1,
      transition: { duration: 0.8, ease: [0.4, 0, 0.2, 1] }
    })
  }

  const contentVariants = {
    hidden: { opacity: 0, y: 40 },
    visible: {
      opacity: 1, y: 0,
      transition: { duration: 0.8, delay: 0.3, ease: [0.4, 0, 0.2, 1], staggerChildren: 0.1 }
    },
    exit: { opacity: 0, y: -20, transition: { duration: 0.4 } }
  }

  const itemVariants = {
    hidden: { opacity: 0, y: 30 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.4, 0, 0.2, 1] } }
  }

  return (
    <section
      {...studio('homepage', homepageData?.id, 'hero_slides')}
      className="hero-slider" aria-roledescription="carousel" aria-label="Featured collections"
      onPointerEnter={event => { if (event.pointerType === 'mouse') setHovering(true) }}
      onPointerLeave={() => setHovering(false)}
      onFocus={event => { if (event.target.matches(':focus-visible')) setPaused(true) }}
      onKeyDown={event => {
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
          event.preventDefault()
          if (event.key === 'ArrowRight') nextSlide()
          else prevSlide()
        }
      }}
      onTouchStart={event => { touch.current = event.touches.length === 1 ? event.touches[0] : null }}
      onTouchEnd={finishSwipe}
      onTouchCancel={() => { touch.current = null }}
    >
      <motion.div key={key} custom={direction} variants={reducedMotion ? undefined : slideVariants}
        initial="enter" animate="center" className="hero-slide-bg">
        {slide.type === 'video' ? (
          <video ref={video} className="hero-slide-media" src={slide.src} muted loop playsInline
            poster={slide.poster || undefined} aria-label={slide.alt || slide.title.join(' ')} preload="metadata" onError={failMedia} />
        ) : slides === defaultSlides ? (
          <ProductImage className={'hero-slide-media hero-slide-image' + (stopped ? ' is-paused' : '')}
            src={slide.src} alt="" />
        ) : (
          <img className={'hero-slide-media hero-slide-image' + (stopped ? ' is-paused' : '')}
            src={slide.src} alt={slide.alt || ''} onError={failMedia} />
        )}
        <div className="hero-slide-overlay" />
      </motion.div>

      {/* Logo - Top Left */}
      <Link to="/" className="hero-logo" {...studio('business_settings', business?.id, 'store_name','logo')}>
        <ProductImage src={business?.logo} artworkFallback="/logo.png" alt={business?.storeName || 'UNISTYLES'} />
      </Link>

      {/* Side Navigation Menu - Left */}
      <nav className="hero-side-nav" aria-label="Featured categories">
        {sideMenuItems.map((item, idx) => (
          <Link key={idx} to={item.link} className="hero-side-link">
            {item.label}
          </Link>
        ))}
      </nav>

      {/* Main Content - Center */}
      <AnimatePresence mode="wait" initial={!reducedMotion}>
        <motion.div
          key={key}
          variants={reducedMotion ? undefined : contentVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="hero-content"
        >
          <div className="hero-content-inner">
            <motion.h1 variants={reducedMotion ? undefined : itemVariants} className="hero-title">
              <span className="hero-title-line">{slide.title[0]}</span>
              <span className="hero-title-line hero-title-italic">{slide.title[1]}</span>
            </motion.h1>

            <motion.p variants={reducedMotion ? undefined : itemVariants} className="hero-subtitle">
              {slide.subtitle}
            </motion.p>

            {slide.cta && (
              <motion.div variants={reducedMotion ? undefined : itemVariants}>
                <Link to={slide.cta.link} className="hero-cta">{slide.cta.text}</Link>
              </motion.div>
            )}
          </div>
        </motion.div>
      </AnimatePresence>

      {/* Slide Counter - Bottom Left */}
      <div className="hero-counter">
        <span className="hero-counter-current">{formatNumber(currentSlide + 1)}</span>
        <span className="hero-counter-sep">/</span>
        <span className="hero-counter-total">{formatNumber(totalSlides)}</span>
        {totalSlides > 1 && <div className="hero-progress">
          <div className="hero-progress-bar" key={key} style={{
            animation: 'storeSlideProgress ' + duration + 'ms linear both',
            animationPlayState: stopped ? 'paused' : 'running'
          }} />
        </div>}
      </div>

      {/* Navigation Arrows - Bottom Center */}
      {(totalSlides > 1 || slide.type === 'video') && <div className="hero-arrows">
        <button hidden={totalSlides < 2} onClick={prevSlide} className="hero-arrow" aria-label="Previous slide">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M19 12H5M12 19l-7-7 7-7" />
          </svg>
        </button>
        <button className="hero-arrow" type="button" aria-label={paused ? 'Play slideshow' : 'Pause slideshow'}
          onClick={() => { setPaused(!paused); setHovering(false) }}>
          <span aria-hidden="true">{paused ? '▶' : 'Ⅱ'}</span>
        </button>
        <button hidden={totalSlides < 2} onClick={nextSlide} className="hero-arrow" aria-label="Next slide">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M5 12h14M12 5l7 7-7 7" />
          </svg>
        </button>
      </div>}

      {/* Thumbnail Navigation - Right Side */}
      {totalSlides > 1 && <div className="hero-thumbnails">
        {slides.map((s, idx) => (
          <button
            key={s.id + '-' + s.src}
            aria-current={idx === currentSlide ? 'true' : undefined}
            onClick={() => goToSlide(idx)}
            className={`hero-thumb ${idx === currentSlide ? 'active' : ''}`}
            aria-label={`Go to slide ${idx + 1}`}
          >
            {s.type === 'video' ? (
              <div className="hero-thumb-video-icon">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="white">
                  <polygon points="5,3 19,12 5,21" />
                </svg>
              </div>
            ) : (
              <ProductImage src={s.src} alt="" loading="lazy" />
            )}
          </button>
        ))}
      </div>}
    </section>
  )
}

export default HeroSlider
