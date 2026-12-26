import ProductImage from '../components/ProductImage'
import { useState, useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { cartStore } from '../stores/cartStore'
import { PAYMENT_METHODS } from '../config'
import { getCheckoutOrderUrl, getCartOrderUrl, getGeneralQuestionUrl } from '../utils/whatsapp'
import { useDeliveryZones } from '../hooks/useDeliveryZones'
import AddressAutocomplete from '../components/AddressAutocomplete'
import { getToken } from '../utils/session'
import { cartSignature, checkoutAmounts, checkoutRequest, orderNumberPattern, orderIdPattern, selectedAddress } from '../utils/checkout'

const attemptKey = 'unistyles.checkout.pending'
function checkoutKey() {
  const id = sessionStorage.getItem(attemptKey) || crypto.randomUUID()
  sessionStorage.setItem(attemptKey, id)
  return id
}

function Checkout() {
  const navigate = useNavigate()
  const { zones, allAreas, calculateFee, isLoading, error: deliveryError, refetch, sentooAvailable } = useDeliveryZones()
  const [cart, setCart] = useState(cartStore.getCart())
  const [cartWarning, setCartWarning] = useState('')
  const [total, setTotal] = useState(cartStore.getTotal())
  const [step, setStep] = useState(1) // 1: Info, 2: Payment, 3: Confirm
  const [order, setOrder] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [checkingCoupon, setCheckingCoupon] = useState(false)
  const submittingRef = useRef(false)
  const currentCart = useRef(cartSignature(cart))
  const [orderError, setOrderError] = useState('')
  const [couponCode, setCouponCode] = useState('')
  const [couponDiscount, setCouponDiscount] = useState(0)
  const [couponApplied, setCouponApplied] = useState('')
  const [couponError, setCouponError] = useState('')

  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    address: '',
    area: '',
    landmark: '',
    paymentMethod: 'cod',
    notes: '',
    lat: null,
    lng: null
  })
  const [autoDetectedNote, setAutoDetectedNote] = useState('')

  useEffect(() => cartStore.subscribe(newCart => {
    const signature = cartSignature(newCart)
    if (signature !== currentCart.current) {
      currentCart.current = signature
      setCouponApplied('')
      setCouponDiscount(0)
      setCouponError('')
      if (!submittingRef.current) {
        setStep(previous => previous === 3 ? 2 : previous)
        setOrderError('Your cart changed. Review the total and reapply any coupon.')
      }
    }
    setCart([...newCart])
    setTotal(cartStore.getTotal())
  }), [])

  const feeInfo = calculateFee(formData.area, total)
  const { fee: deliveryFee, zone: selectedZone, threshold: zoneThreshold } = feeInfo
  const expected = checkoutAmounts(total, deliveryFee, couponDiscount)
  const orderTotal = expected?.total
  const paymentUnavailable = formData.paymentMethod === 'sentoo' && (!sentooAvailable || orderTotal < 1)

  const applyCoupon = async () => {
    if (!couponCode.trim() || checkingCoupon || submitting) return
    const signature = currentCart.current
    setCheckingCoupon(true)
    setCouponError('')
    try {
      const data = await checkoutRequest('coupons/apply', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: couponCode.trim(), subtotal: Number(total.toFixed(2)) })
      })
      if (currentCart.current !== signature) return
      if (!data?.couponCode || !Number.isFinite(data.discount) || data.discount < 0 || data.discount > total) {
        throw new Error('Could not verify the discount.')
      }
      setCouponDiscount(data.discount)
      setCouponApplied(data.couponCode)
    } catch (error) {
      setCouponError(error.message)
    } finally { setCheckingCoupon(false) }
  }

  const removeCoupon = () => {
    setCouponCode('')
    setCouponDiscount(0)
    setCouponApplied('')
    setCouponError('')
  }

  const handleChange = e => {
    const { name, value } = e.target
    if (name === 'area') setAutoDetectedNote('')
    setFormData(previous => ({ ...previous, [name]: value, ...(name === 'area' ? { lat: null, lng: null } : {}) }))
  }

  const handleSubmit = e => {
    e.preventDefault()
    if (submittingRef.current || checkingCoupon) return
    setOrderError('')
    if (!cartStore.isReady()) {
      setOrderError('Please refresh your cart and check the available quantities.')
      return
    }
    if (!selectedZone || !expected) {
      setStep(1)
      setOrderError('Please select a covered delivery area.')
    } else if (step === 1) {
      if (!formData.address.trim() || !formData.firstName.trim() || !formData.lastName.trim() ||
          !/^\+?[\d ().-]{7,19}$/.test(formData.phone.trim()) || !/^\d{7,15}$/.test(formData.phone.replace(/\D/g, ''))) {
        setOrderError('Please check your name, phone number and street address.')
        return
      }
      setStep(2)
    } else if (paymentUnavailable) {
      setStep(2)
      setOrderError('Sentoo is unavailable for this amount or store. Choose another payment method.')
    } else if (step === 2) {
      setStep(3)
    } else {
      placeOrder()
    }
  }

  const placeOrder = async () => {
    if (submittingRef.current) return
    submittingRef.current = true
    setSubmitting(true)
    const snapshot = cartSignature(cart)
    try {
      const token = getToken()
      const headers = { 'Content-Type': 'application/json' }
      if (token) headers.Authorization = 'Bearer ' + token
      const { order: confirmed } = await checkoutRequest('orders', {
        method: 'POST', headers,
        body: JSON.stringify({
          checkoutId: checkoutKey(), expected,
          items: cart.map(item => ({
            productId: item.id, quantity: item.quantity, price: Number(item.price),
            size: item.size || null, color: item.color || null
          })),
          paymentMethod: formData.paymentMethod === 'bank' ? 'bank_transfer' : formData.paymentMethod,
          shippingAddress: {
            name: (formData.firstName.trim() + ' ' + formData.lastName.trim()).trim(),
            phone: formData.phone, street: formData.address, city: formData.area, area: formData.area,
            landmark: formData.landmark || null, lat: formData.lat, lng: formData.lng
          },
          guestEmail: formData.email.trim(), notes: formData.notes || null, couponCode: couponApplied || undefined
        })
      })
      if (!orderNumberPattern.test(confirmed?.orderNumber) || !orderIdPattern.test(confirmed?.id) ||
          !Number.isFinite(confirmed.total) || !Array.isArray(confirmed.items)) {
        throw new Error('We could not verify the order number. Please contact the store before placing another order.')
      }
      setOrder(confirmed)
      sessionStorage.removeItem(attemptKey)
      const cleared = cartSignature(cartStore.getCart()) === snapshot && await cartStore.clearCart()
      const warning = cleared ? '' : 'The order was received, but the cart could not be cleared. Check it before ordering again.'
      setCartWarning(warning)
      if (confirmed.paymentMethod === 'sentoo') {
        navigate('/payment/callback?orderId=' + confirmed.id, {
          replace: true, state: { start: true, orderNumber: confirmed.orderNumber, warning }
        })
      }
    } catch (error) {
      if (error.status >= 400 && error.status < 500) sessionStorage.removeItem(attemptKey)
      if (error.status === 409) {
        removeCoupon()
        cartStore.syncWithBackend()
        refetch()
      }
      setOrderError(error.message || 'Could not verify your order. Please try again.')
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  if (!cart.length && !order && cartStore.isPending()) {
    return <p role="status" style={{ textAlign: 'center', padding: 48 }}>Checking your cart…</p>
  }

  if (!cart.length && !order && cartStore.getError()) {
    return (
      <section style={{ textAlign: 'center', padding: 48 }}>
        <p role="alert">{cartStore.getError()}</p>
        <button type="button" className="btn-outline" onClick={() => cartStore.syncWithBackend()}>Refresh cart</button>
      </section>
    )
  }

  if (!cart.length && !order) {
    return (
      <section style={{ padding: '100px 20px', background: 'var(--cream-bg)', textAlign: 'center', minHeight: '60vh' }}>
        <h2 style={{ marginBottom: 15 }}>Your cart is empty</h2>
        <p style={{ marginBottom: 30 }}>Add some products to continue checkout.</p>
        <Link to="/" className="btn-shop">Continue Shopping</Link>
      </section>
    )
  }

  if (order) {
    const whatsapp = order.paymentMethod === 'whatsapp' || order.paymentMethod === 'bank_transfer'
    return (
      <section style={{ padding: '80px 20px', background: 'var(--cream-bg)', textAlign: 'center', minHeight: '60vh' }}>
        <h2 style={{ fontFamily: "'Playfair Display', serif", marginBottom: 15 }}>Order received</h2>
        {cartWarning && <p role="alert">{cartWarning}</p>}
        <p role="status" style={{ fontSize: 18, fontWeight: 600 }}>{order.orderNumber} · XCG {order.total.toFixed(2)}</p>
        <p style={{ margin: '18px auto', maxWidth: 520 }}>
          {order.paymentMethod === 'bank_transfer' ? 'Payment pending. Ask us for the bank details and use your order number as the transfer reference.'
            : order.paymentMethod === 'whatsapp' ? 'Please open WhatsApp to confirm delivery and payment with the store.'
              : order.paymentMethod === 'cod' ? 'Please pay in cash when your order arrives.' : 'Check your payment status below.'}
        </p>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 12, flexWrap: 'wrap' }}>
          {whatsapp && (
            <a className="btn-shop" target="_blank" rel="noopener noreferrer" href={getCheckoutOrderUrl({
              ...order, customer: order.shippingAddress.name, address: [order.shippingAddress.street, order.shippingAddress.area, order.shippingAddress.landmark].filter(Boolean).join(', ')
            })}>{order.paymentMethod === 'bank_transfer' ? 'Request bank details on WhatsApp' : 'Confirm via WhatsApp'}</a>
          )}
          <Link to={'/track-order?orderNumber=' + order.orderNumber} className="btn-outline">Track Order</Link>
          <Link to="/" className="btn-outline">Continue Shopping</Link>
        </div>
      </section>
    )
  }

  return (
    <>
      {/* Breadcrumb */}
      <div style={{ background: 'var(--cream-bg)', padding: '15px 0' }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '0 20px', fontSize: '13px' }}>
          <Link to="/" style={{ color: 'var(--charcoal)', textDecoration: 'none' }}>Home</Link>
          <span style={{ margin: '0 10px', color: 'var(--text-tertiary)' }}>/</span>
          <span style={{ color: 'var(--muted-gold)' }}>Checkout</span>
        </div>
      </div>

      {/* Progress Steps */}
      <div style={{ background: 'var(--white)', padding: '20px 0', borderBottom: '1px solid var(--border-light)' }}>
        <div style={{ maxWidth: '600px', margin: '0 auto', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          {['Information', 'Payment', 'Confirm'].map((label, i) => (
            <div key={label} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{
                width: '30px',
                height: '30px',
                borderRadius: '50%',
                background: step > i ? 'var(--muted-gold)' : step === i + 1 ? 'var(--dark)' : 'var(--border)',
                color: 'white',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '14px',
                fontWeight: '600'
              }}>
                {step > i + 1 ? <i className="fas fa-check"></i> : i + 1}
              </div>
              <span style={{ fontSize: '14px', color: step >= i + 1 ? 'var(--dark)' : 'var(--text-tertiary)' }}>{label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Checkout Content */}
      <section style={{ padding: '40px 0', background: 'var(--cream-bg)' }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '0 20px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 400px), 1fr))', gap: '40px' }}>
          {/* Form */}
          <div>
            <form onSubmit={handleSubmit} aria-busy={submitting}>
              {!cartStore.isReady() && !cartStore.isPending() && (
                <div role="alert" style={{ marginBottom: 16 }}>
                  <p>{cartStore.getError() || 'Some items are unavailable. Review your cart before placing the order.'}</p>
                  <button type="button" className="btn-outline" onClick={() => cartStore.syncWithBackend()}>Refresh cart</button>
                </div>
              )}
              {orderError && (
                <div role="alert" style={{ background: 'var(--error-bg)', color: 'var(--error)', padding: 12, marginBottom: 16 }}>
                  {orderError} <a href={getGeneralQuestionUrl()} target="_blank" rel="noopener noreferrer">Contact us</a>
                </div>
              )}
              {step === 1 && (
                <div style={{ background: 'var(--white)', padding: '30px', borderRadius: '10px' }}>
                  <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: '24px', marginBottom: '25px' }}>
                    Contact Information
                  </h2>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 165px), 1fr))', gap: '20px' }}>
                    <div>
                      <label style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>First Name *</label>
                      <input type="text" aria-label="First name" maxLength={95} name="firstName" value={formData.firstName} onChange={handleChange} required
                        style={{ width: '100%', padding: '12px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }} />
                    </div>
                    <div>
                      <label style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Last Name *</label>
                      <input type="text" aria-label="Last name" maxLength={95} name="lastName" value={formData.lastName} onChange={handleChange} required
                        style={{ width: '100%', padding: '12px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }} />
                    </div>
                  </div>

                  <div style={{ marginTop: '20px' }}>
                    <label style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Email *</label>
                    <input type="email" aria-label="Email" maxLength={255} name="email" value={formData.email} onChange={handleChange} required
                      style={{ width: '100%', padding: '12px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }} />
                  </div>

                  <div style={{ marginTop: '20px' }}>
                    <label style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Phone (WhatsApp) *</label>
                    <input type="tel" aria-label="Phone" maxLength={20} name="phone" value={formData.phone} onChange={handleChange} required
                      style={{ width: '100%', padding: '12px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }}
                      placeholder="+5999 XXX XXXX" />
                  </div>

                  <h3 style={{ fontFamily: "'Playfair Display', serif", fontSize: '20px', marginTop: '30px', marginBottom: '20px' }}>
                    Delivery Address
                  </h3>

                  <div>
                    <label style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Street Address *</label>
                    <AddressAutocomplete
                      value={formData.address}
                      onChange={address => {
                        setFormData(previous => ({ ...previous, address, area: '', lat: null, lng: null }))
                        setAutoDetectedNote('')
                      }}
                      onPick={picked => {
                        const next = selectedAddress(picked, allAreas)
                        setFormData(previous => ({ ...previous, ...next }))
                        setAutoDetectedNote(next.area ? 'Please confirm your area below.' : 'Select your delivery area below.')
                      }}
                      required
                      placeholder="e.g. Caracasbaaiweg, Saliña, Willemstad…"
                    />
                    {autoDetectedNote && (
                      <p style={{ fontSize: '12px', color: 'var(--muted-gold)', marginTop: '6px' }}>
                        <i className="fas fa-magic" style={{ marginRight: '5px' }}></i>{autoDetectedNote}
                      </p>
                    )}
                  </div>

                  <div style={{ marginTop: '20px' }}>
                    <label style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Area *</label>
                    {isLoading && <p role="status">Loading delivery areas…</p>}
                    {deliveryError && (
                      <div role="alert" style={{ margin: '12px 0' }}>
                        <p>We cannot verify delivery rates right now. Your cart has been saved.</p>
                        <button type="button" className="btn-outline" onClick={() => refetch()}>Retry</button>{' '}
                        <a target="_blank" rel="noopener noreferrer" href={getCartOrderUrl(cart, total)}>Ask on WhatsApp</a>
                      </div>
                    )}
                    <select aria-label="Delivery area" name="area" disabled={isLoading || !!deliveryError} value={formData.area} onChange={handleChange} required
                      style={{ width: '100%', padding: '12px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }}>
                      <option value="">Select area</option>
                      {zones.map(zone => (
                        <optgroup key={zone.id} label={`${zone.name} — ${zone.fee === 0 ? 'FREE' : `XCG ${zone.fee}`}`}>
                          {zone.neighborhoods.map(n => (
                            <option key={`${zone.id}-${n.name}`} value={n.name}>{n.name}</option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    {selectedZone && (
                      <p style={{ fontSize: '12px', color: 'var(--dark-warmth)', marginTop: '6px' }}>
                        <i className="fas fa-truck" style={{ marginRight: '5px', color: selectedZone.color }}></i>
                        {selectedZone.name} • {selectedZone.estimatedDays} •{' '}
                        {feeInfo.qualifiesForFree ? (
                          <strong style={{ color: '#3D7A5F' }}>FREE delivery</strong>
                        ) : (
                          <>XCG {selectedZone.fee.toFixed(2)} {zoneThreshold != null && '(free from XCG ' + zoneThreshold.toFixed(2) + ')'}</>
                        )}
                      </p>
                    )}
                  </div>

                  <div style={{ marginTop: '20px' }}>
                    <label style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Landmark (optional)</label>
                    <input type="text" aria-label="Landmark" maxLength={500} name="landmark" value={formData.landmark} onChange={handleChange}
                      style={{ width: '100%', padding: '12px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }}
                      placeholder="Near..." />
                  </div>

                  <button type="submit" disabled={!selectedZone || checkingCoupon || !cartStore.isReady()} className="btn-shop" style={{ width: '100%', marginTop: '30px', padding: '15px' }}>
                    Continue to Payment
                  </button>
                </div>
              )}

              {step === 2 && (
                <div style={{ background: 'var(--white)', padding: '30px', borderRadius: '10px' }}>
                  <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: '24px', marginBottom: '25px' }}>
                    Payment Method
                  </h2>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                    {PAYMENT_METHODS.filter(m => m.enabled && (m.id !== 'sentoo' || (sentooAvailable && orderTotal >= 1))).map(method => (
                      <label key={method.id} style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '15px',
                        padding: '20px',
                        border: formData.paymentMethod === method.id ? '2px solid var(--muted-gold)' : '1px solid var(--border)',
                        borderRadius: '8px',
                        cursor: 'pointer',
                        background: formData.paymentMethod === method.id ? 'var(--cream-bg)' : 'white'
                      }}>
                        <input
                          type="radio"
                          name="paymentMethod"
                          value={method.id}
                          checked={formData.paymentMethod === method.id}
                          onChange={handleChange}
                          style={{ width: '18px', height: '18px' }}
                        />
                        <i className={`fas ${method.icon}`} style={{ fontSize: '24px', color: 'var(--muted-gold)', width: '30px' }}></i>
                        <div>
                          <p style={{ fontWeight: '600', marginBottom: '3px' }}>{method.name}</p>
                          <p style={{ fontSize: '13px', color: 'var(--dark-warmth)' }}>{method.id === 'bank' ? 'Contact the store for verified bank details after ordering.' : method.description}</p>
                        </div>
                      </label>
                    ))}

                    {/* WhatsApp Order Option */}
                    <label style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '15px',
                      padding: '20px',
                      border: formData.paymentMethod === 'whatsapp' ? '2px solid #1B4D4F' : '1px solid var(--border)',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      background: formData.paymentMethod === 'whatsapp' ? '#F3EDE6' : 'white'
                    }}>
                      <input
                        type="radio"
                        name="paymentMethod"
                        value="whatsapp"
                        checked={formData.paymentMethod === 'whatsapp'}
                        onChange={handleChange}
                        style={{ width: '18px', height: '18px' }}
                      />
                      <i className="fab fa-whatsapp" style={{ fontSize: '24px', color: '#1B4D4F', width: '30px' }}></i>
                      <div>
                        <p style={{ fontWeight: '600', marginBottom: '3px' }}>Order via WhatsApp</p>
                        <p style={{ fontSize: '13px', color: 'var(--dark-warmth)' }}>Complete your order through WhatsApp chat</p>
                      </div>
                    </label>
                  </div>

                  <div style={{ marginTop: '25px' }}>
                    <label style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Order Notes (optional)</label>
                    <textarea aria-label="Order notes" maxLength={2000} name="notes" value={formData.notes} onChange={handleChange}
                      style={{ width: '100%', padding: '12px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px', minHeight: '80px' }}
                      placeholder="Any special instructions..." />
                  </div>

                  <div style={{ display: 'flex', gap: '15px', marginTop: '30px' }}>
                    <button type="button" onClick={() => setStep(1)} className="btn-outline" style={{ flex: 1 }}>
                      Back
                    </button>
                    <button type="submit" disabled={submitting || checkingCoupon || !cartStore.isReady()} className="btn-shop" style={{ flex: 2 }}>
                      Review Order
                    </button>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div style={{ background: 'var(--white)', padding: '30px', borderRadius: '10px' }}>
                  <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: '24px', marginBottom: '25px' }}>
                    Review Your Order
                  </h2>


                  {/* Customer Info */}
                  <div style={{ marginBottom: '25px', padding: '20px', background: 'var(--cream-bg)', borderRadius: '8px' }}>
                    <h4 style={{ fontSize: '14px', fontWeight: '600', marginBottom: '10px' }}>Delivery To:</h4>
                    <p style={{ fontSize: '14px' }}>{formData.firstName} {formData.lastName}</p>
                    <p style={{ fontSize: '14px' }}>{formData.address}</p>
                    <p style={{ fontSize: '14px' }}>{formData.area}, Curacao</p>
                    <p style={{ fontSize: '14px' }}>{formData.phone}</p>
                  </div>

                  {/* Payment */}
                  <div style={{ marginBottom: '25px', padding: '20px', background: 'var(--cream-bg)', borderRadius: '8px' }}>
                    <h4 style={{ fontSize: '14px', fontWeight: '600', marginBottom: '10px' }}>Payment Method:</h4>
                    <p style={{ fontSize: '14px' }}>
                      {formData.paymentMethod === 'whatsapp'
                        ? 'Order via WhatsApp'
                        : PAYMENT_METHODS.find(m => m.id === formData.paymentMethod)?.name}
                    </p>
                  </div>

                  <div style={{ display: 'flex', gap: '15px', marginTop: '30px' }}>
                    <button type="button" disabled={submitting} onClick={() => setStep(2)} className="btn-outline" style={{ flex: 1 }}>
                      Back
                    </button>
                    <button type="submit" disabled={submitting || checkingCoupon || !cartStore.isReady()} className="btn-shop" style={{ flex: 2 }}>
                      {submitting ? 'Placing order…' : formData.paymentMethod === 'whatsapp' ? 'Place Order & Confirm via WhatsApp' : 'Place Order'}
                    </button>
                  </div>
                </div>
              )}
            </form>
          </div>

          {/* Order Summary */}
          <div>
            <div style={{ background: 'var(--white)', padding: '25px', borderRadius: '10px', position: 'sticky', top: '100px' }}>
              <h3 style={{ fontFamily: "'Playfair Display', serif", fontSize: '20px', marginBottom: '20px' }}>
                Order Summary
              </h3>

              {/* Items */}
              <div style={{ maxHeight: '300px', overflowY: 'auto', marginBottom: '20px' }}>
                {cart.map((item) => (
                  <div key={`${item.id}-${item.size}-${item.color}`} style={{
                    display: 'flex',
                    gap: '12px',
                    paddingBottom: '12px',
                    marginBottom: '12px',
                    borderBottom: '1px solid var(--border-light)'
                  }}>
                    <div style={{ width: '60px', height: '60px', position: 'relative' }}>
                      <ProductImage product={item} alt={item.name}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '5px' }} />
                      <span style={{
                        position: 'absolute', top: '-8px', right: '-8px',
                        background: 'var(--dark)', color: 'white',
                        width: '20px', height: '20px', borderRadius: '50%',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: '11px', fontWeight: '600'
                      }}>
                        {item.quantity}
                      </span>
                    </div>
                    <div style={{ flex: 1 }}>
                      <p style={{ fontSize: '13px', fontWeight: '500' }}>{item.name}</p>
                      {(item.inStock === false || (item.stockQuantity != null && item.quantity > item.stockQuantity)) &&
                        <p style={{ color: 'var(--error)' }}>Unavailable in this quantity</p>}
                      {(item.size || item.color) && (
                        <p style={{ fontSize: '11px', color: 'var(--dark-warmth)' }}>
                          {item.size} {item.color}
                        </p>
                      )}
                    </div>
                    <p style={{ fontSize: '14px', fontWeight: '600' }}>XCG {(item.price * item.quantity).toFixed(2)}</p>
                  </div>
                ))}
              </div>

              {/* Coupon Code */}
              <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: '15px', marginBottom: '15px' }}>
                {couponApplied ? (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px', background: '#E8F5E9', borderRadius: '5px' }}>
                    <div>
                      <span style={{ fontSize: '13px', color: '#3D7A5F', fontWeight: '600' }}>
                        <i className="fas fa-tag" style={{ marginRight: '6px' }}></i>{couponApplied}
                      </span>
                      <span style={{ fontSize: '12px', color: '#3D7A5F', marginLeft: '8px' }}>-XCG {couponDiscount.toFixed(2)}</span>
                    </div>
                    <button type="button" aria-label="Remove coupon" disabled={submitting} onClick={removeCoupon} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '14px', color: '#c0392b' }}>
                      <i className="fas fa-times"></i>
                    </button>
                  </div>
                ) : (
                  <div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <input type="text" aria-label="Coupon code" disabled={checkingCoupon || submitting} value={couponCode} onChange={e => setCouponCode(e.target.value)}
                        placeholder="Coupon code" onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), applyCoupon())}
                        style={{ flex: 1, minWidth: 0, padding: '10px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '13px' }}
                      />
                      <button type="button" disabled={checkingCoupon || submitting} onClick={applyCoupon} className="btn-outline" style={{ padding: '10px 15px', fontSize: '13px', whiteSpace: 'nowrap' }}>
                        Apply
                      </button>
                    </div>
                    {couponError && <p style={{ fontSize: '12px', color: '#c0392b', marginTop: '5px' }}>{couponError}</p>}
                  </div>
                )}
              </div>

              {/* Totals */}
              <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: '15px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
                  <span>Subtotal</span>
                  <span>XCG {total.toFixed(2)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
                  <span>Delivery</span>
                  <span>{deliveryFee == null ? 'Select an area' : deliveryFee === 0 ? 'FREE' : `XCG ${deliveryFee.toFixed(2)}`}</span>
                </div>
                {couponDiscount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px', color: '#3D7A5F' }}>
                    <span>Discount</span>
                    <span>-XCG {couponDiscount.toFixed(2)}</span>
                  </div>
                )}
                {selectedZone && zoneThreshold != null && !feeInfo.qualifiesForFree && (
                  <p style={{ fontSize: '12px', color: 'var(--muted-gold)', marginBottom: '10px' }}>
                    Add XCG {(zoneThreshold - total).toFixed(2)} more for free delivery in {selectedZone.name}
                  </p>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: '600', fontSize: '18px', borderTop: '1px solid var(--border-light)', paddingTop: '15px', marginTop: '10px' }}>
                  <span>Total</span>
                  <span>{orderTotal == null ? 'Pending delivery rate' : 'XCG ' + orderTotal.toFixed(2)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}

export default Checkout
