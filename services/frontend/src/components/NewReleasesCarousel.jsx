import { useState, useEffect } from 'react'
import { useReducedMotion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { studio } from '../services/homeContent'
import ProductImage from './ProductImage'

function NewReleasesCarousel({ products, title, edit }) {
  const reducedMotion = useReducedMotion()
  const [currentIndex, setCurrentIndex] = useState(0)
  const [paused, setPaused] = useState(() => !!reducedMotion || (typeof document !== 'undefined' && document.documentElement.hasAttribute('data-us-studio')))
  const [hovering, setHovering] = useState(false)
  const totalItems = products?.length || 0

  useEffect(() => {
    if (reducedMotion) setPaused(true)
  }, [reducedMotion])

  useEffect(() => {
    if (totalItems < 2 || paused || hovering) return
    const timeout = setTimeout(() => setCurrentIndex(i => (i + 1) % totalItems), 5000)
    return () => clearTimeout(timeout)
  }, [currentIndex, totalItems, paused, hovering])

  if (!totalItems) return null

  function move(direction) {
    setPaused(true)
    setCurrentIndex(previous => (previous + direction + totalItems) % totalItems)
  }

  const count = Math.min(5, totalItems)
  const visible = Array.from({ length: count }, (_, i) => {
    const position = i - Math.floor((count - 1) / 2)
    return { ...products[(currentIndex + position + totalItems) % totalItems], position }
  })

  const getCardStyles = (position) => {
    const configs = {
      '-2': {
        left: '5%',
        transform: 'scale(0.7)',
        opacity: 0.5,
        zIndex: 1,
        width: '240px',
        height: '340px'
      },
      '-1': {
        left: '18%',
        transform: 'scale(0.85)',
        opacity: 0.8,
        zIndex: 2,
        width: '280px',
        height: '400px'
      },
      '0': {
        left: '50%',
        transform: 'translateX(-50%) scale(1)',
        opacity: 1,
        zIndex: 3,
        width: '340px',
        height: '480px'
      },
      '1': {
        right: '18%',
        left: 'auto',
        transform: 'scale(0.85)',
        opacity: 0.8,
        zIndex: 2,
        width: '280px',
        height: '400px'
      },
      '2': {
        right: '5%',
        left: 'auto',
        transform: 'scale(0.7)',
        opacity: 0.5,
        zIndex: 1,
        width: '240px',
        height: '340px'
      }
    }

    return configs[position.toString()] || configs['0']
  }

  return (
    <section className="release-carousel" aria-label={title} aria-roledescription="carousel"
      onFocus={event => { if (event.target.matches(':focus-visible')) setPaused(true) }}
      onPointerEnter={event => { if (event.pointerType === 'mouse') setHovering(true) }}
      onPointerLeave={() => setHovering(false)}
      style={{background: 'var(--off-white)', padding: '60px 0', overflow: 'hidden'}}>
      {/* Header */}
      <div style={{textAlign: 'center', marginBottom: '50px'}}>
        <h2 {...edit} style={{
          fontFamily: 'var(--font-body)',
          fontSize: '14px',
          fontWeight: '600',
          letterSpacing: '3px',
          textTransform: 'uppercase',
          color: 'var(--charcoal)',
          margin: 0
        }}>
          {title}
        </h2>
        {totalItems > 1 && <button type="button" className="release-toggle"
          onClick={() => {setPaused(!paused); setHovering(false)}}>
          {paused ? 'Play' : 'Pause'} carousel
        </button>}
      </div>

      {/* Carousel Container */}
      <div style={{position: 'relative', height: '520px', maxWidth: '1400px', margin: '0 auto'}}>
        {/* Cards */}
        {visible.map((item) => {
          const styles = getCardStyles(item.position)
          const isCenter = item.position === 0

          return (
            <Link
              to={item.link}
              {...studio('products', item.id, 'name', 'image', 'price', 'badge')}
              key={item.id}
              className={'release-card' + (isCenter ? ' current' : '')}
              aria-label={item.name}
              style={{
                position: 'absolute',
                top: '50%',
                marginTop: `-${parseInt(styles.height) / 2}px`,
                left: styles.left,
                right: styles.right,
                width: styles.width,
                height: styles.height,
                transform: styles.transform,
                opacity: styles.opacity,
                zIndex: styles.zIndex,
                borderRadius: '16px',
                overflow: 'hidden',
                boxShadow: isCenter ? '0 25px 50px rgba(0,0,0,0.25)' : '0 10px 30px rgba(0,0,0,0.15)',
                transition: 'all 0.5s cubic-bezier(0.4, 0, 0.2, 1)',
                cursor: 'pointer',
                textDecoration: 'none'
              }}
            >
              {/* Background Image */}
              <ProductImage product={item} alt="" style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover'
              }} />

              {/* Top Badges */}
              <div style={{
                position: 'absolute',
                top: '16px',
                left: '16px',
                right: '16px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                zIndex: 2
              }}>
                {/* Category Badge */}
                {item.category && <span style={{
                  background: 'rgba(0,0,0,0.6)',
                  color: 'white',
                  padding: '6px 12px',
                  borderRadius: '4px',
                  fontSize: '10px',
                  fontFamily: 'var(--font-body)',
                  fontWeight: '600',
                  letterSpacing: '1px',
                  textTransform: 'uppercase'
                }}>
                  {item.category}
                </span>}

                {/* NEW Badge */}
                {item.badge && (
                  <span style={{
                    background: item.badge === 'NEW!' ? 'var(--gold)' : 'var(--charcoal)',
                    color: 'white',
                    padding: '6px 12px',
                    borderRadius: '4px',
                    fontSize: '10px',
                    fontFamily: 'var(--font-body)',
                    fontWeight: '700',
                    letterSpacing: '0.5px'
                  }}>
                    {item.badge}
                  </span>
                )}
              </div>

              {/* Gradient Overlay */}
              <div style={{
                position: 'absolute',
                bottom: 0,
                left: 0,
                right: 0,
                height: '60%',
                background: 'linear-gradient(to top, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.5) 50%, transparent 100%)',
                zIndex: 1
              }} />

              {/* Content */}
              <div style={{
                position: 'absolute',
                bottom: 0,
                left: 0,
                right: 0,
                padding: '24px',
                zIndex: 2
              }}>
                <h3 style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: isCenter ? '20px' : '16px',
                  fontWeight: '600',
                  color: 'white',
                  margin: '0 0 6px 0',
                  textTransform: 'uppercase',
                  letterSpacing: '0.5px'
                }}>
                  {item.name}
                </h3>
                <p style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: '13px',
                  color: 'rgba(255,255,255,0.8)',
                  margin: '0 0 16px 0'
                }}>
                  {item.subtitle}
                </p>
                <span style={{
                  display: 'inline-block',
                  background: 'var(--gold)',
                  color: 'white',
                  border: 'none',
                  padding: '10px 20px',
                  borderRadius: '50px',
                  fontSize: '11px',
                  fontFamily: 'var(--font-body)',
                  fontWeight: '600',
                  letterSpacing: '1px',
                  textTransform: 'uppercase',
                  cursor: 'pointer',
                  transition: 'background 0.3s'
                }}>
                  Shop Now
                </span>
              </div>
            </Link>
          )
        })}

        {totalItems > 1 && <>
        <button
          className="release-arrow"
          onClick={() => move(-1)}
          style={{
            position: 'absolute',
            left: '20px',
            top: '50%',
            transform: 'translateY(-50%)',
            zIndex: 10,
            width: '50px',
            height: '50px',
            borderRadius: '50%',
            background: 'white',
            border: '1px solid var(--border)',
            boxShadow: '0 4px 15px rgba(0,0,0,0.1)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'all 0.3s'
          }}
          aria-label="Previous product"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--charcoal)" strokeWidth="2">
            <path d="M15 19l-7-7 7-7" />
          </svg>
        </button>

        <button
          className="release-arrow"
          onClick={() => move(1)}
          style={{
            position: 'absolute',
            right: '20px',
            top: '50%',
            transform: 'translateY(-50%)',
            zIndex: 10,
            width: '50px',
            height: '50px',
            borderRadius: '50%',
            background: 'white',
            border: '1px solid var(--border)',
            boxShadow: '0 4px 15px rgba(0,0,0,0.1)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'all 0.3s'
          }}
          aria-label="Next product"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--charcoal)" strokeWidth="2">
            <path d="M9 5l7 7-7 7" />
          </svg>
        </button>
        </>}
      </div>
    </section>
  )
}

export default NewReleasesCarousel
