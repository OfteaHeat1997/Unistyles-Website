import {useStoreContact} from '../hooks/useStoreContact'
import DestinationMap from '../components/DestinationMap'
import ProductImage from '../components/ProductImage'
import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { cartStore } from '../stores/cartStore'
import { PAYMENT_METHODS } from '../config'
import { getCheckoutOrderUrl } from '../utils/whatsapp'
import AddressAutocomplete from '../components/AddressAutocomplete'
import { mapLink, whatsapp, paySentoo } from '../utils/delivery'

import {useAuth} from '../contexts/AuthContext'
function Checkout() {
  const {chat}=useStoreContact()
  const {user}=useAuth()
  const [channel,setChannel]=useState('web')
  const navigate = useNavigate()
  const [checkoutKey]=useState(()=>crypto.randomUUID())
  const [mode,setMode] = useState('pickup')
  const pickup = mode === 'pickup'
  const [quote,setQuote] = useState(null)
  const [runId,setRunId] = useState('')
  const [refresh,setRefresh] = useState(0)
  const [cart, setCart] = useState(cartStore.getCart())
  const [total, setTotal] = useState(cartStore.getTotal())
  const [step, setStep] = useState(1) // 1: Info, 2: Payment, 3: Confirm
  const [busy, setBusy] = useState(false)
  const [sentooEnabled, setSentooEnabled] = useState(false)
  useEffect(() => {
    fetch('/api/payments/options').then(r => r.json()).then(data => setSentooEnabled(data.sentoo)).catch(() => {})
  }, [])
  const [orderError, setOrderError] = useState('')
  const [couponCode, setCouponCode] = useState('')
  const [couponDiscount, setCouponDiscount] = useState(0)
  const [couponApplied, setCouponApplied] = useState('')
  const [couponError, setCouponError] = useState('')

  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '', whatsapp: '',
    address: '',
    area: '',
    landmark: '',
    paymentMethod: 'cod',
    notes: '',
    lat: null,
    lng: null
  })
  const { lat,lng } = formData
  useEffect(() => {
    let stale = false
    setQuote(null)
    setRunId('')
    fetch('/api/delivery/quote',{ method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify({lat,lng}) })
      .then(res => { if (!res.ok) throw new Error(); return res.json() })
      .then(q => { if (!stale) setQuote(q) })
      .catch(() => { if (!stale) setQuote({error:true,runs:[]}) })
    return () => { stale=true }
  },[lat,lng,refresh,mode])

  useEffect(() => {
    const unsubscribe = cartStore.subscribe((newCart) => {
      setCart(newCart)
      setTotal(cartStore.getTotal())
    })
    return unsubscribe
  }, [])

  const selectedZone = pickup ? null : quote?.zone
  const area = pickup ? 'Pickup' : selectedZone?.name
  const windows = (quote?.runs || []).filter(r=>r.area===(pickup?'pickup':selectedZone?.slug))
  const coordinatePickup=Boolean(pickup && quote?.coordinatePickup && quote.policy?.address && !windows.length)
  const run = coordinatePickup ? {pickup_point:quote.policy.address,window_label:'Previa coordinación'} :
    windows.find(r=>String(r.id)===runId)
  const net = Number((total - couponDiscount).toFixed(2))
  const zoneThreshold = quote?.threshold ?? 100
  const needsQuote = !pickup && !selectedZone
  const deliveryFee = pickup || (selectedZone?.free_enabled && net>=zoneThreshold) ? 0 : selectedZone?.fee ?? 0
  const orderTotal = Number((net + deliveryFee).toFixed(2))

  const applyCoupon = async () => {
    setCouponError('')
    if (!couponCode.trim() || busy) return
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
        setStep(1)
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
    setStep(1)
    setCouponCode('')
    setCouponDiscount(0)
    setCouponApplied('')
    setCouponError('')
  }

  const handleChange = (e) => {
    const { name, value } = e.target
    setFormData(prev => ({ ...prev, [name]: value }))
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    if (busy || !cart.length) return
    if (needsQuote || !run || !area) return setStep(1)
    window.scrollTo(0, 0)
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
    setBusy(true)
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
          fulfilment:mode, coordinatePickup, runId:run.id,
          expectedTotal: orderTotal, checkoutKey,channel,
          paymentMethod: formData.paymentMethod,
          shippingAddress: {
            name: `${formData.firstName} ${formData.lastName}`,
            phone: formData.phone, whatsapp: formData.whatsapp || undefined,
            street: pickup ? run.pickup_point : formData.address,
            city: area,
            area,
            landmark: formData.landmark || null,
            lat: formData.lat,
            lng: formData.lng
          },
          guestEmail: !token || channel!=='web' ? formData.email : undefined,
          notes: formData.notes || null,
          couponCode: couponApplied || undefined
        })
      })

      const data = await response.json()

      if (!response.ok) {
        setRefresh(n=>n+1)
        setStep(1)
        throw new Error(data.error || data.errors?.[0]?.msg || 'Failed to place order')
      }

      const { orderNumber: confirmedOrderNumber, id } = data.order
      await cartStore.clearCart()
      if(channel!=='web') return navigate('/admin/delivery',{replace:true})
      navigate('/track-order?order=' + confirmedOrderNumber, { replace: true })
      if (formData.paymentMethod === 'sentoo') {
        // The tracking page can resume this same order if the redirect fails.
        try {
          await paySentoo(id)
        } catch (error) {
          navigate('/track-order?order=' + confirmedOrderNumber, { replace: true, state: { paymentError: error.message } })
        }
      }
      // For WhatsApp orders, also open wa.me link as convenience/fallback
      if (formData.paymentMethod === 'whatsapp') {
        const whatsappUrl = getCheckoutOrderUrl({chat,
          orderNumber: confirmedOrderNumber,
          customer: `${formData.firstName} ${formData.lastName}`,
          address: (pickup ? run.pickup_point : formData.address) + ', ' + area,
          items: cart,
          subtotal: total,
          deliveryFee,
          total: orderTotal
        })
        window.open(whatsappUrl, '_blank', 'noopener,noreferrer')
      }

    } catch (error) {
      setBusy(false)
      setOrderError(error.message || 'Failed to place order. Please try again.')
    }
  }

  if (cart.length === 0 && !busy) {
    return (
      <section style={{ padding: '100px 0', background: 'var(--cream-bg)', textAlign: 'center', minHeight: '60vh' }}>
        <i className="fas fa-shopping-bag" style={{ fontSize: '64px', color: 'var(--border)', marginBottom: '20px' }}></i>
        <h2 style={{ fontFamily: "'Playfair Display', serif", marginBottom: '15px' }}>Your cart is empty</h2>
        <p style={{ marginBottom: '30px' }}>Add some products to continue checkout.</p>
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
        <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '0 20px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 410px), 1fr))', gap: '40px' }}>
          {/* Form */}
          <div>
            <form onSubmit={handleSubmit}>
              {step === 1 && (
                <div style={{ background: 'var(--white)', padding: '30px', borderRadius: '10px' }}>
                  <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: '24px', marginBottom: '25px' }}>
                    Contact Information
                  </h2>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 145px), 1fr))', gap: '20px' }}>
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
                     {user?.role==='admin' && <label>Origen de la venta<select value={channel} onChange={e=>setChannel(e.target.value)}>
                      {['web','WhatsApp','Instagram','Facebook','Direct'].map(k=><option key={k}>{k}</option>)}
                    </select></label>}
                    <input type="tel" name="phone"  pattern="[+]?[0-9]{7,15}" title="7–15 digits, including country code" value={formData.phone} onChange={handleChange} required
                      style={{ width: '100%', padding: '12px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }}
                      placeholder="+5999 XXX XXXX" />
                  </div>

                  {orderError && <p role="alert" style={{color:'#a32b21'}}>{orderError}</p>}
                  <h3 style={{ marginBlock:20 }}>How would you like to receive your order?</h3>
                  <div style={{display:'grid',gap:10}}>
                    {['pickup','delivery'].map(m=><label key={m} style={{padding:14,borderRadius:10,
                      border:mode===m?'2px solid #1B4D4F':'1px solid #ddd',cursor:'pointer'}}>
                      <input type="radio" name="fulfilment" checked={mode===m} onChange={()=>{
                        setMode(m)
                        setFormData(f=>({...f,paymentMethod:sentooEnabled?'sentoo':m==='pickup'?'cod':'bank_transfer'}))
                      }} /> {m==='pickup'?'Free pickup · Retiro gratis':'Home delivery · Entrega a domicilio'}
                    </label>)}
                    <p>Discreet packaging · Empaque discreto</p>
                  </div>
                  {!pickup && <div style={{display:'grid',gap:10,marginTop:16}}>
                    <label>Street & house number · Dirección</label>
                    <AddressAutocomplete value={formData.address} required
                      onChange={address=>setFormData(f=>({...f,address}))}
                      onPick={p=>setFormData(f=>({...f,address:p.street,lat:p.lat,lng:p.lng}))}/>
                    <label>Landmark · Referencia
                      <input required name="landmark" value={formData.landmark} onChange={handleChange}
                        style={{padding:12,width:'100%'}} />
                    </label>
                    <p>Mark your entrance to check coverage and price. · Marca la entrada para calcular el envío.</p>
                    <label>WhatsApp · leave blank if same as phone
                      <input type="tel" name="whatsapp" pattern="[+]?[0-9]{7,15}" value={formData.whatsapp} onChange={handleChange}/>
                    </label>
                    <DestinationMap address={formData} onPick={(lat,lng)=>setFormData(f=>({...f,lat,lng}))}/>
                    {selectedZone && <strong>{area} · XCG {deliveryFee.toFixed(2)}</strong>}
                    {quote && lat && needsQuote && <p>Outside confirmed coverage. · Zona por confirmar.</p>}
                  </div>}
                  <div style={{display:'grid',gap:10,marginTop:18}}>
                    {pickup && quote?.policy && <p>Free by appointment · Previa coordinación<br/><a href={mapLink({street:quote.policy.address})} target="_blank" rel="noreferrer">{quote.policy.address} ↗</a><br/>Wait for the ready message before collecting.</p>}
                    {windows.length>0 && <strong>Next available · Próximo horario<br/>{windows[0].day} · {windows[0].window_label}</strong>}
                    {!quote ? <p>Checking availability…</p> : quote.error ? <p>Calendar unavailable</p> :
                      coordinatePickup ? <p>Te contactaremos para acordar el día y la hora de recogida.</p> : windows.length ? <label>Choose a time · Horario de Curaçao
                        <select required aria-label="Window" value={runId} onChange={e=>setRunId(e.target.value)}
                          style={{padding:12,width:'100%',marginTop:8}}>
                          <option value="">Select date and time</option>
                          {windows.map(r=><option key={r.id} value={r.id}>{r.day} · {r.window_label} {r.pickup_point}</option>)}
                        </select>
                      </label> : (pickup || lat) && <p>No available times · Sin horarios disponibles</p>}
                    {run && <div style={{background:'var(--cream-bg)',padding:14}}>
                      <strong>{run.pickup_point || formData.address}</strong>
                      {!coordinatePickup && <p>Request subject to store confirmation. Booking closes · Cierre {run.cutoff}</p>}
                      <p>Online payment hold · Reserva de pago de hasta 30 min.</p>
                    </div>}
                    {!coordinatePickup && !windows.length && quote && <>
                      <button type="button" className="btn-outline" onClick={()=>setRefresh(n=>n+1)}>Refresh times</button>
                      <a className="btn-whatsapp" target="_blank" rel="noreferrer"
                        href={whatsapp('Please confirm '+mode+' availability and price for '+(pickup?'pickup':formData.address)+' · XCG '+net.toFixed(2),chat)}>
                        To be confirmed by WhatsApp ↗</a>
                    </>}
                  </div>
                  <button disabled={!run || needsQuote} type="submit" className="btn-shop" style={{ width: '100%', marginTop: '30px', padding: '15px' }}>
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
                    {PAYMENT_METHODS.filter(m => m.enabled && (pickup || m.id !== 'cod') && (m.id !== 'sentoo' || sentooEnabled)).map(method => (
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
                        <i className={`fas ${method.icon.startsWith('fa-') ? method.icon : 'fa-' + method.icon}`} style={{ fontSize: '24px', color: 'var(--muted-gold)', width: '30px' }}></i>
                        <div>
                          <p style={{ fontWeight: '600', marginBottom: '3px' }}>{method.id==='cod'?'Cash at pickup':method.name}</p>
                          <p style={{ fontSize: '13px', color: 'var(--dark-warmth)' }}>{method.id==='cod'?'Pay when collecting your package':method.description}</p>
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
                    <button type="button" onClick={() => setStep(1)} className="btn-outline" style={{ flex: 1, paddingInline: 8 }}>
                      Back
                    </button>
                    <button disabled={busy || needsQuote} type="submit" className="btn-shop" style={{ flex: 2, paddingInline: 8 }}>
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
                    <h4 style={{ fontSize: '14px', fontWeight: '600', marginBottom: '10px' }}>{pickup?'Pickup':'Delivery'} · {run?.day} {run?.window_label}</h4>
                    <p style={{ fontSize: '14px' }}>{formData.firstName} {formData.lastName}</p>
                    <p style={{ fontSize: '14px' }}>{pickup?run?.pickup_point:formData.address}</p>
                    <p style={{ fontSize: '14px' }}>{area}, Curacao</p>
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
                    <button type="button" onClick={() => setStep(2)} className="btn-outline" style={{ flex: 1, paddingInline: 8 }}>
                      Back
                    </button>
                    <button disabled={busy || needsQuote} type="submit" className="btn-shop" style={{ flex: 2, paddingInline: 8 }}>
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
                        style={{ flex: 1, minWidth: 0, padding: '10px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '13px' }}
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
                  <span>{pickup?'Pickup':'Delivery'}</span>
                  <span>{needsQuote ? 'Confirm pin' : deliveryFee === 0 ? 'FREE' : `XCG ${deliveryFee.toFixed(2)}`}</span>
                </div>
                {couponDiscount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px', color: '#3D7A5F' }}>
                    <span>Discount</span>
                    <span>-XCG {couponDiscount.toFixed(2)}</span>
                  </div>
                )}
                {selectedZone?.free_enabled && net < zoneThreshold && (
                  <p style={{ fontSize: '12px', color: 'var(--muted-gold)', marginBottom: '10px' }}>
                    Add XCG {(zoneThreshold - net).toFixed(2)} more for free delivery in {selectedZone.name}
                  </p>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: '600', fontSize: '18px', borderTop: '1px solid var(--border-light)', paddingTop: '15px', marginTop: '10px' }}>
                  <span>{needsQuote ? 'Before delivery' : 'Total'}</span>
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
