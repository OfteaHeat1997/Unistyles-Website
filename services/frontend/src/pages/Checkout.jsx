import ProductImage from '../components/ProductImage'
import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { cartStore } from '../stores/cartStore'
import { PAYMENT_METHODS } from '../config'
import { getCheckoutOrderUrl } from '../utils/whatsapp'
import { useDeliveryZones } from '../hooks/useDeliveryZones'
import AddressAutocomplete from '../components/AddressAutocomplete'
import { findZoneByPoint } from '../data/curacaoZones'

function Checkout() {
  const navigate = useNavigate()
  const { zones, allAreas, calculateFee, freeShippingThreshold } = useDeliveryZones()
  const [cart, setCart] = useState(cartStore.getCart())
  const [total, setTotal] = useState(cartStore.getTotal())
  const [step, setStep] = useState(1) // 1: Info, 2: Payment, 3: Confirm
  const [orderPlaced, setOrderPlaced] = useState(false)
  const [orderNumber, setOrderNumber] = useState('')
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

  useEffect(() => {
    const unsubscribe = cartStore.subscribe((newCart) => {
      setCart(newCart)
      setTotal(cartStore.getTotal())
    })
    return unsubscribe
  }, [])

  const feeInfo = calculateFee(formData.area, total)
  const deliveryFee = feeInfo.fee
  const selectedZone = feeInfo.zone
  const zoneThreshold = feeInfo.threshold ?? freeShippingThreshold
  const orderTotal = total + deliveryFee - couponDiscount

  const applyCoupon = async () => {
    setCouponError('')
    if (!couponCode.trim()) return
    try {
      const res = await fetch('/api/coupons/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: couponCode.trim(), subtotal: total })
      })
      const data = await res.json()
      if (res.ok) {
        setCouponDiscount(data.discount)
        setCouponApplied(data.couponCode)
      } else {
        setCouponError(data.error || 'Invalid coupon')
        setCouponDiscount(0)
        setCouponApplied('')
      }
    } catch {
      setCouponError('Failed to validate coupon')
    }
  }

  const removeCoupon = () => {
    setCouponCode('')
    setCouponDiscount(0)
    setCouponApplied('')
    setCouponError('')
  }

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value })
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    if (step === 1) {
      setStep(2)
    } else if (step === 2) {
      setStep(3)
    } else {
      // Place order
      placeOrder()
    }
  }

  const placeOrder = async () => {
    setOrderError('')

    try {
      // Build auth headers
      const headers = { 'Content-Type': 'application/json' }
      const token = localStorage.getItem('token')
      if (token) {
        headers['Authorization'] = `Bearer ${token}`
      }

      // All payment methods (including 'whatsapp') go through the API
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          items: cart.map(item => ({
            productId: item.id,
            quantity: item.quantity,
            size: item.size || null,
            color: item.color || null
          })),
          paymentMethod: formData.paymentMethod,
          shippingAddress: {
            name: `${formData.firstName} ${formData.lastName}`,
            phone: formData.phone,
            street: formData.address,
            city: formData.area,
            area: formData.area,
            landmark: formData.landmark || null,
            lat: formData.lat,
            lng: formData.lng
          },
          guestEmail: !token ? formData.email : undefined,
          notes: formData.notes || null,
          couponCode: couponApplied || undefined
        })
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Failed to place order')
      }

      // Success - store order number and clear cart
      const confirmedOrderNumber = data.orderNumber || data.order?.orderNumber || 'UNI-' + Date.now().toString().slice(-8)
      const confirmedOrderId = data.order?.id

      // For Sentoo payments, redirect to Sentoo payment screen
      if (formData.paymentMethod === 'sentoo' && confirmedOrderId) {
        try {
          const sentooResponse = await fetch('/api/payments/sentoo', {
            method: 'POST',
            headers,
            body: JSON.stringify({ orderId: confirmedOrderId })
          })
          const sentooData = await sentooResponse.json()

          if (sentooResponse.ok && sentooData.paymentUrl) {
            // Store payment info for retry on callback page
            localStorage.setItem(`sentoo_payment_${confirmedOrderId}`, JSON.stringify({
              paymentUrl: sentooData.paymentUrl,
              qrCodeUrl: sentooData.qrCodeUrl,
              orderNumber: confirmedOrderNumber
            }))

            // Open Sentoo payment in new tab, navigate app to callback page to poll status
            cartStore.clearCart()
            window.open(sentooData.paymentUrl, '_blank')
            navigate(`/payment/callback?orderId=${confirmedOrderId}&attempt=pending`)
            return
          } else {
            throw new Error(sentooData.error || 'Failed to initialize Sentoo payment')
          }
        } catch (sentooError) {
          console.error('Sentoo payment init failed:', sentooError)
          setOrderError(sentooError.message || 'Failed to initialize payment. Please try again.')
          return
        }
      }

      // For non-Sentoo methods, show confirmation as before
      setOrderNumber(confirmedOrderNumber)
      setOrderPlaced(true)
      cartStore.clearCart()

      // For WhatsApp orders, also open wa.me link as convenience/fallback
      if (formData.paymentMethod === 'whatsapp') {
        const whatsappUrl = getCheckoutOrderUrl({
          orderNumber: confirmedOrderNumber,
          customer: `${formData.firstName} ${formData.lastName}`,
          address: `${formData.address}, ${formData.area}`,
          items: cart,
          subtotal: total,
          deliveryFee,
          total: orderTotal
        })
        window.open(whatsappUrl, '_blank')
      }

    } catch (error) {
      console.error('Order placement failed:', error)
      setOrderError(error.message || 'Failed to place order. Please try again.')
    }
  }

  if (cart.length === 0 && !orderPlaced) {
    return (
      <section style={{ padding: '100px 0', background: 'var(--cream-bg)', textAlign: 'center', minHeight: '60vh' }}>
        <i className="fas fa-shopping-bag" style={{ fontSize: '64px', color: 'var(--border)', marginBottom: '20px' }}></i>
        <h2 style={{ fontFamily: "'Playfair Display', serif", marginBottom: '15px' }}>Your cart is empty</h2>
        <p style={{ marginBottom: '30px' }}>Add some products to continue checkout.</p>
        <Link to="/" className="btn-shop">Continue Shopping</Link>
      </section>
    )
  }

  if (orderPlaced) {
    return (
      <section style={{ padding: '100px 0', background: 'var(--cream-bg)', textAlign: 'center', minHeight: '60vh' }}>
        <i className="fas fa-check-circle" style={{ fontSize: '80px', color: '#3D7A5F', marginBottom: '20px' }}></i>
        <h2 style={{ fontFamily: "'Playfair Display', serif", marginBottom: '15px' }}>Order Placed Successfully!</h2>
        {orderNumber && (
          <p style={{ marginBottom: '10px', fontSize: '18px', fontWeight: '600', color: 'var(--dark)' }}>
            Order Number: {orderNumber}
          </p>
        )}
        <p style={{ marginBottom: '10px', color: 'var(--charcoal)' }}>
          Thank you for your order. We will contact you shortly to confirm.
        </p>
        <p style={{ marginBottom: '30px', color: 'var(--dark-warmth)' }}>
          Payment method: {formData.paymentMethod === 'whatsapp'
            ? 'Order via WhatsApp'
            : PAYMENT_METHODS.find(m => m.id === formData.paymentMethod)?.name}
        </p>
        <Link to="/" className="btn-shop">Continue Shopping</Link>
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
        <div style={{ maxWidth: '600px', margin: '0 auto', display: 'flex', justifyContent: 'space-between' }}>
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
        <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '0 20px', display: 'grid', gridTemplateColumns: '1fr 400px', gap: '40px' }}>
          {/* Form */}
          <div>
            <form onSubmit={handleSubmit}>
              {step === 1 && (
                <div style={{ background: 'var(--white)', padding: '30px', borderRadius: '10px' }}>
                  <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: '24px', marginBottom: '25px' }}>
                    Contact Information
                  </h2>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
                    <div>
                      <label style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>First Name *</label>
                      <input type="text" name="firstName" value={formData.firstName} onChange={handleChange} required
                        style={{ width: '100%', padding: '12px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }} />
                    </div>
                    <div>
                      <label style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Last Name *</label>
                      <input type="text" name="lastName" value={formData.lastName} onChange={handleChange} required
                        style={{ width: '100%', padding: '12px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }} />
                    </div>
                  </div>

                  <div style={{ marginTop: '20px' }}>
                    <label style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Email *</label>
                    <input type="email" name="email" value={formData.email} onChange={handleChange} required
                      style={{ width: '100%', padding: '12px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }} />
                  </div>

                  <div style={{ marginTop: '20px' }}>
                    <label style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Phone (WhatsApp) *</label>
                    <input type="tel" name="phone" value={formData.phone} onChange={handleChange} required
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
                      onChange={(v) => setFormData(prev => ({ ...prev, address: v }))}
                      onPick={(picked) => {
                        const detectedZone = findZoneByPoint([picked.lat, picked.lng])
                        const matchedNeighborhood = detectedZone?.neighborhoods?.find(
                          n => n.name.toLowerCase() === (picked.area || '').toLowerCase()
                        )
                        setFormData(prev => ({
                          ...prev,
                          address: picked.street,
                          lat: picked.lat,
                          lng: picked.lng,
                          // Prefer the neighborhood that matches our backend zone catalog;
                          // fall back to the first neighborhood of the detected zone, or whatever Nominatim gave us.
                          area: matchedNeighborhood?.name
                            || detectedZone?.neighborhoods?.[0]?.name
                            || picked.area
                            || prev.area
                        }))
                        if (detectedZone) {
                          setAutoDetectedNote(
                            `Auto-detected: ${detectedZone.name} (${detectedZone.fee === 0 ? 'FREE' : `XCG ${detectedZone.fee}`})`
                          )
                        } else {
                          setAutoDetectedNote('Address found, but outside known delivery zones — please pick an area manually.')
                        }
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
                    <select name="area" value={formData.area} onChange={handleChange} required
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
                          <>XCG {selectedZone.fee} (free over XCG {zoneThreshold})</>
                        )}
                      </p>
                    )}
                  </div>

                  <div style={{ marginTop: '20px' }}>
                    <label style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Landmark (optional)</label>
                    <input type="text" name="landmark" value={formData.landmark} onChange={handleChange}
                      style={{ width: '100%', padding: '12px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }}
                      placeholder="Near..." />
                  </div>

                  <button type="submit" className="btn-shop" style={{ width: '100%', marginTop: '30px', padding: '15px' }}>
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
                    {PAYMENT_METHODS.filter(m => m.enabled).map(method => (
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
                          <p style={{ fontSize: '13px', color: 'var(--dark-warmth)' }}>{method.description}</p>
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
                    <textarea name="notes" value={formData.notes} onChange={handleChange}
                      style={{ width: '100%', padding: '12px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px', minHeight: '80px' }}
                      placeholder="Any special instructions..." />
                  </div>

                  <div style={{ display: 'flex', gap: '15px', marginTop: '30px' }}>
                    <button type="button" onClick={() => setStep(1)} className="btn-outline" style={{ flex: 1 }}>
                      Back
                    </button>
                    <button type="submit" className="btn-shop" style={{ flex: 2 }}>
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

                  {orderError && (
                    <div style={{ background: 'var(--error-bg)', color: 'var(--error)', padding: '12px', borderRadius: '5px', marginBottom: '20px', fontSize: '14px' }}>
                      {orderError}
                    </div>
                  )}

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
                    <button type="button" onClick={() => setStep(2)} className="btn-outline" style={{ flex: 1 }}>
                      Back
                    </button>
                    <button type="submit" className="btn-shop" style={{ flex: 2 }}>
                      {formData.paymentMethod === 'whatsapp' ? 'Complete via WhatsApp' : 'Place Order'}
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
                    <button onClick={removeCoupon} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '14px', color: '#c0392b' }}>
                      <i className="fas fa-times"></i>
                    </button>
                  </div>
                ) : (
                  <div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <input type="text" value={couponCode} onChange={e => setCouponCode(e.target.value)}
                        placeholder="Coupon code" onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), applyCoupon())}
                        style={{ flex: 1, padding: '10px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '13px' }}
                      />
                      <button type="button" onClick={applyCoupon} className="btn-outline" style={{ padding: '10px 15px', fontSize: '13px', whiteSpace: 'nowrap' }}>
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
                  <span>{deliveryFee === 0 ? 'FREE' : `XCG ${deliveryFee.toFixed(2)}`}</span>
                </div>
                {couponDiscount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px', color: '#3D7A5F' }}>
                    <span>Discount</span>
                    <span>-XCG {couponDiscount.toFixed(2)}</span>
                  </div>
                )}
                {selectedZone && !feeInfo.qualifiesForFree && (
                  <p style={{ fontSize: '12px', color: 'var(--muted-gold)', marginBottom: '10px' }}>
                    Add XCG {(zoneThreshold - total).toFixed(2)} more for free delivery in {selectedZone.name}
                  </p>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: '600', fontSize: '18px', borderTop: '1px solid var(--border-light)', paddingTop: '15px', marginTop: '10px' }}>
                  <span>Total</span>
                  <span>XCG {orderTotal.toFixed(2)}</span>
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
