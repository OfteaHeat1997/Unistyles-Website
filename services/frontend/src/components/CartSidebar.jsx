import { useDeliveryZones } from '../hooks/useDeliveryZones'
import ProductImage from '../components/ProductImage'
import { useState, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { cartStore } from '../stores/cartStore'
import { useStoreContact } from '../hooks/useStoreContact'
import { getCartOrderUrl } from '../utils/whatsapp'

function CartSidebar({ isOpen, onClose }) {
  const { chat } = useStoreContact()
  const { homeDeliveryAvailable, deliveryMinimum } = useDeliveryZones()
  const [cart, setCart] = useState(cartStore.getCart())
  const [itemCount, setItemCount] = useState(cartStore.getItemCount())
  const [total, setTotal] = useState(cartStore.getTotal())

  useEffect(() => {
    const unsubscribe = cartStore.subscribe((newCart) => {
      setCart(newCart)
      setItemCount(cartStore.getItemCount())
      setTotal(cartStore.getTotal())
    })
    return unsubscribe
  }, [])

  const [, refresh] = useState(0)
  const panel = useRef(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => cartStore.subscribe(() => refresh(v => v + 1)), [])
  useEffect(() => {
    if (!isOpen) return
    const opener = document.activeElement
    const bodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panel.current?.querySelector('button')?.focus()
    const keys = e => {
      if (e.key === 'Escape') { e.preventDefault(); closeRef.current(); return }
      if (e.key !== 'Tab') return
      const focusable = panel.current.querySelectorAll('button:not(:disabled),a[href]')
      const first = focusable[0], last = focusable[focusable.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', keys)
    cartStore.syncWithBackend()
    return () => {
      document.removeEventListener('keydown', keys)
      document.body.style.overflow = bodyOverflow
      opener?.focus()
    }
  }, [isOpen])
  const busy = cartStore.isPending()
  const problem = cartStore.getError()
  const previous = cartStore.previousItems()

  if (!isOpen) return null

  return (
    <>
      {/* Overlay */}
      <div
        className="cart-overlay"
        onClick={onClose}
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0,0,0,0.5)',
          zIndex: 1001
        }}
      />

      {/* Cart Sidebar */}
      <div
        className="cart-sidebar" ref={panel} role="dialog" aria-modal="true" aria-label="Shopping cart"
        style={{
          position: 'fixed',
          top: 0,
          right: 0,
          width: '400px',
          maxWidth: '100%',
          height: '100dvh',
          background: 'var(--white)',
          zIndex: 1002,
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '-5px 0 30px rgba(0,0,0,0.1)'
        }}
      >
        {/* Header */}
        <div style={{
          padding: '20px',
          borderBottom: '1px solid var(--border-light)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}>
          <h3 style={{ fontFamily: "'Playfair Display', serif", fontSize: '20px', margin: 0 }}>
            Shopping Cart ({itemCount})
          </h3>
          <button
            aria-label="Close cart" onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              fontSize: '24px',
              cursor: 'pointer',
              color: 'var(--charcoal)'
            }}
          >
            <i className="fas fa-times"></i>
          </button>
        </div>

        {/* Cart Items */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '20px' }}>
          {problem && <p role="alert">{problem} <button type="button" disabled={busy} onClick={cartStore.syncWithBackend}>Refresh cart</button></p>}
          {busy && <p role="status">Updating cart…</p>}
          {previous.length > 0 && !busy && !problem && (
            <section aria-label="Previous guest cart" style={{ marginBottom: 20 }}>
              <h4>Items from your previous cart</h4>
              <p>These items are not in your total. Add them again to check today's price and stock.</p>
              {previous.map((item, index) => (
                <div key={index} style={{ margin: '14px 0' }}>
                  <p>{[item.name, item.size, item.color].filter(Boolean).join(' · ')} × {item.quantity}</p>
                  <button className="btn-small" type="button" onClick={() =>
                    cartStore.addItem({ id: item.id }, item.quantity, item.size || '', item.color || '')}>
                    Add again
                  </button>
                </div>
              ))}
              <button type="button" onClick={cartStore.dismissPrevious}>Dismiss previous items</button>
            </section>
          )}
          {cart.length === 0 && !busy && !problem && !previous.length ? (
            <div style={{ textAlign: 'center', padding: '40px 20px' }}>
              <i className="fas fa-shopping-bag" style={{ fontSize: '48px', color: 'var(--border)', marginBottom: '20px' }}></i>
              <p style={{ color: 'var(--charcoal)', marginBottom: '20px' }}>Your cart is empty</p>
              <button onClick={onClose} className="btn-shop" style={{ padding: '12px 30px' }}>
                Continue Shopping
              </button>
            </div>
          ) : (
            cart.map((item) => (
              <div
                key={`${item.id}-${item.size}-${item.color}`}
                style={{
                  display: 'flex',
                  gap: '15px',
                  paddingBottom: '15px',
                  marginBottom: '15px',
                  borderBottom: '1px solid var(--border-light)'
                }}
              >
                {/* Image */}
                <div style={{ width: '80px', height: '80px', flexShrink: 0 }}>
                  <ProductImage product={item}
                    alt={item.name}
                    style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '8px' }}
                  />
                </div>

                {/* Details */}
                <div style={{ flex: 1 }}>
                  <h4 style={{ fontSize: '14px', fontWeight: '500', marginBottom: '5px' }}>{item.name}</h4>
                  {(item.size || item.color) && (
                    <p style={{ fontSize: '12px', color: 'var(--dark-warmth)', marginBottom: '5px' }}>
                      {item.size && `Size: ${item.size}`}
                      {item.size && item.color && ' | '}
                      {item.color && `Color: ${item.color}`}
                    </p>
                  )}
                  <p style={{ fontSize: '14px', fontWeight: '600', color: 'var(--charcoal)' }}>
                    XCG {item.price.toFixed(2)}
                    {(item.inStock === false || (item.stockQuantity != null && item.quantity > item.stockQuantity)) && <span role="alert"> · Check availability or remove this item</span>}
                  </p>

                  {/* Quantity Controls */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '10px' }}>
                    <button
                      aria-label={['Decrease quantity for', item.name, item.size, item.color].filter(Boolean).join(' ')} disabled={busy || item.quantity <= 1}
                      onClick={() => cartStore.updateQuantity(item.id, item.quantity - 1, item.size, item.color)}
                      style={{
                        width: '28px',
                        height: '28px',
                        border: '1px solid var(--border)',
                        background: 'white',
                        cursor: 'pointer',
                        borderRadius: '4px'
                      }}
                    >
                      -
                    </button>
                    <span style={{ fontSize: '14px', minWidth: '20px', textAlign: 'center' }}>
                      {item.quantity}
                    </span>
                    <button
                      aria-label={['Increase quantity for', item.name, item.size, item.color].filter(Boolean).join(' ')} disabled={busy || item.inStock === false || item.quantity >= (item.stockQuantity ?? 99)}
                      onClick={() => cartStore.updateQuantity(item.id, item.quantity + 1, item.size, item.color)}
                      style={{
                        width: '28px',
                        height: '28px',
                        border: '1px solid var(--border)',
                        background: 'white',
                        cursor: 'pointer',
                        borderRadius: '4px'
                      }}
                    >
                      +
                    </button>
                    <button
                      aria-label={['Remove', item.name, item.size, item.color].filter(Boolean).join(' ')} disabled={busy}
                      onClick={() => cartStore.removeItem(item.id, item.size, item.color)}
                      style={{
                        marginLeft: 'auto',
                        background: 'none',
                        border: 'none',
                        color: 'var(--text-tertiary)',
                        cursor: 'pointer',
                        fontSize: '14px'
                      }}
                    >
                      <i className="fas fa-trash"></i>
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        {cart.length > 0 && (
          <div style={{ padding: '20px', borderTop: '1px solid var(--border-light)', background: 'var(--cream-bg)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '15px' }}>
              <span style={{ fontSize: '16px', fontWeight: '500' }}>Subtotal:</span>
              <span style={{ fontSize: '18px', fontWeight: '600' }}>XCG {total.toFixed(2)}</span>
            </div>
            {deliveryMinimum != null && <p style={{ marginBottom: 14 }}>Free delivery in eligible zones from XCG {deliveryMinimum} after discounts.</p>}
            <p role="status" style={{ fontSize: '12px', color: 'var(--dark-warmth)', marginBottom: '15px' }}>
              {homeDeliveryAvailable ? 'Check pickup and delivery options at checkout.'
                : 'Home delivery is unavailable online. Choose free pickup or ask us on WhatsApp.'}
            </p>
            {cartStore.isReady() && <><Link
              to="/checkout"
              className="btn-shop"
              onClick={onClose}
              style={{ display: 'block', textAlign: 'center', width: '100%' }}
            >
              Checkout
            </Link>
            <a
              href={getCartOrderUrl(cart, total, chat)}
              className="btn-whatsapp"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'flex',
                justifyContent: 'center',
                marginTop: '10px',
                marginLeft: 0,
                width: '100%'
              }}
            >
              <i className="fab fa-whatsapp"></i>
              Order via WhatsApp
            </a></>}
          </div>
        )}
      </div>
    </>
  )
}

export default CartSidebar
