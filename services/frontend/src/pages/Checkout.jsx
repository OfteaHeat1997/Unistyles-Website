import { useStoreContact } from '../hooks/useStoreContact'
import { useDeliveryZones } from '../hooks/useDeliveryZones'
import DestinationMap from '../components/DestinationMap'
import ProductImage from '../components/ProductImage'
import { useState, useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { cartStore } from '../stores/cartStore'
import { PAYMENT_METHODS } from '../config'
import { getCheckoutOrderUrl, getCartOrderUrl, getGeneralQuestionUrl } from '../utils/whatsapp'
import AddressAutocomplete from '../components/AddressAutocomplete'
import { mapLink, whatsapp, paySentoo } from '../utils/delivery'

import {useAuth} from '../contexts/AuthContext'
import { getToken } from '../utils/session'
import { cartSignature, checkoutLines, checkoutRequest, confirmedOrder, fulfilmentQuote, orderIdPattern } from '../utils/checkout'
import { homeDeliveryOpen, zoneClosed } from '../utils/deliveryAvailability'

function HoldNotice({method}) {
  if (method === 'cod') return null
  return <p role="status">Items are held for up to 30 minutes while payment is pending. <span lang="es">Reservamos tus artículos hasta 30 minutos mientras se confirma el pago.</span></p>
}

const attemptKey = 'unistyles.checkout.pending'
function checkoutKey() {
  const prior = sessionStorage.getItem(attemptKey)
  if (orderIdPattern.test(prior)) return prior
  const key = crypto.randomUUID()
  sessionStorage.setItem(attemptKey, key)
  return key
}

const normalizePhone = number => number.trim().replace(/[ ().-]/g, '')
const validPhone = number => /^\+?\d{7,15}$/.test(normalizePhone(number))

function Checkout() {
  const { chat } = useStoreContact()
  const delivery = useDeliveryZones({ verifyOnMount: true })
  const { user, loading: authLoading } = useAuth()
  const [channel,setChannel]=useState('web')
  const navigate = useNavigate()
  const [mode,setMode] = useState('pickup')
  const pickup = mode === 'pickup'
  const [quote,setQuote] = useState(null)
  const [runId,setRunId] = useState('')
  const [refresh,setRefresh] = useState(0)
  const [cart, setCart] = useState(cartStore.getCart())
  const [total, setTotal] = useState(cartStore.getTotal())
  const [step, setStep] = useState(1) // 1: Info, 2: Payment, 3: Confirm
  const [busy, setBusy] = useState(false)
  const submittingRef = useRef(false)
  const currentCart = useRef(cartSignature(cart))
  const [duplicate, setDuplicate] = useState(false)
  const [checkingCoupon, setCheckingCoupon] = useState(false)
  const [sentooEnabled, setSentooEnabled] = useState(false)
  useEffect(() => {
    checkoutRequest('payments/options').then(data => setSentooEnabled(data?.sentoo === true)).catch(() => {})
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
    checkoutRequest('delivery/quote', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pickup ? { lat: null, lng: null } : { lat, lng })
    }).then(q => {
      if (!Array.isArray(q?.runs)) throw new Error('Invalid calendar')
      if (!stale) setQuote(q)
    }).catch(() => { if (!stale) setQuote({ error: true, runs: [] }) })
    return () => { stale = true }
  }, [lat, lng, refresh, pickup])

  useEffect(() => {
    const update = newCart => {
      const signature = cartSignature(newCart)
      if (signature !== currentCart.current) {
        currentCart.current = signature
        setCouponApplied('')
        setCouponDiscount(0)
        setCouponError('')
        if (!submittingRef.current) {
          setStep(1)
          setOrderError('Your cart changed. Review the total and reapply any coupon.')
        }
      }
      setCart([...newCart])
      setTotal(cartStore.getTotal())
    }
    const unsubscribe = cartStore.subscribe(update)
    update(cartStore.getCart())
    return unsubscribe
  }, [])


  const { homeDeliveryAvailable, selectedZone, area, windows, coordinatePickup, run, net, zoneThreshold,
    needsQuote, deliveryFee, expected, orderTotal } = fulfilmentQuote({
      quote, pickup, runId, subtotal: total, discount: couponDiscount, delivery
    })
  const canUseSentoo = sentooEnabled && expected && orderTotal >= 1
  const canProceed = delivery.available && !delivery.isFetching && !busy && !duplicate && !authLoading && !checkingCoupon && cart.length > 0 &&
    cartStore.isReady() && Boolean(expected && area && run)

  const applyCoupon = async () => {
    if (!couponCode.trim() || checkingCoupon || submittingRef.current || !cartStore.isReady()) return
    const signature = currentCart.current
    setCheckingCoupon(true)
    setCouponError('')
    try {
      const data = await checkoutRequest('coupons/apply', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: couponCode.trim(), subtotal: Number(total.toFixed(2)) })
      })
      if (currentCart.current !== signature) return
      if (!data?.couponCode || !Number.isFinite(data.discount) || data.discount < 0 || data.discount > Number(total.toFixed(2))) {
        throw new Error('Could not verify the discount.')
      }
      setCouponDiscount(data.discount)
      setCouponApplied(data.couponCode)
      setStep(1)
    } catch (error) {
      if (currentCart.current === signature) setCouponError(error.message)
    } finally { setCheckingCoupon(false) }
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

  function startNewOrder() {
    if (!window.confirm('Only continue if you intend to create a separate order. Have you checked the existing order?')) return
    sessionStorage.removeItem(attemptKey)
    setDuplicate(false)
    setOrderError('')
    setStep(1)
  }

  const handleSubmit = e => {
    e.preventDefault()
    if (submittingRef.current || !canProceed) return
    setOrderError('')
    if (!cartStore.isReady() || cartSignature(cartStore.getCart()) !== cartSignature(cart)) {
      setOrderError('Refresh your cart and review it before continuing.')
      return
    }
    window.scrollTo(0, 0)
    if (step === 1) {
      if (!formData.firstName.trim() || !formData.lastName.trim() || !validPhone(formData.phone) ||
          (!pickup && (!formData.address.trim() || !formData.landmark.trim() ||
            (formData.whatsapp.trim() && !validPhone(formData.whatsapp))))) {
        setOrderError('Check the name, phone numbers (7–15 digits), address and landmark.')
        return
      }
      setStep(2)
    } else if (formData.paymentMethod === 'sentoo' && !canUseSentoo) {
      setOrderError('Sentoo is unavailable for this amount. Choose another payment method.')
      setStep(2)
    } else if (step === 2) {
      setStep(3)
    } else {
      placeOrder()
    }
  }

  const placeOrder = async () => {
    if (submittingRef.current || !canProceed) return
    submittingRef.current = true
    setBusy(true)
    const snapshot = cartSignature(cart)
    const token = getToken()
    const headers = { 'Content-Type': 'application/json' }
    if (token) headers.Authorization = 'Bearer ' + token
    let order
    try {
      // Availability can change between the initial quote and confirmation.
      const current = await delivery.refetch()
      if (!current.isSuccess) throw new Error('Checkout is temporarily unavailable. Contact us on WhatsApp.')
      if (!pickup && (!homeDeliveryOpen(current.data, quote) || zoneClosed(current.data, selectedZone))) {
        throw new Error('Delivery is no longer available for this order. Check other times or select free pickup.')
      }
      if (token !== getToken() || !cartStore.isReady() || cartSignature(cartStore.getCart()) !== snapshot) {
        throw new Error('Your cart or account changed. Please review your order again.')
      }
      const result = await checkoutRequest('orders', {
        method: 'POST', headers,
        body: JSON.stringify({
          items: checkoutLines(cart),
          fulfilment: mode, coordinatePickup, runId: run.id,
          expectedTotal: orderTotal, expected, checkoutKey: checkoutKey(), channel,
          paymentMethod: formData.paymentMethod,
          shippingAddress: {
            name: formData.firstName.trim() + ' ' + formData.lastName.trim(),
            phone: normalizePhone(formData.phone),
            whatsapp: !pickup && formData.whatsapp.trim() ? normalizePhone(formData.whatsapp) : undefined,
            street: pickup ? run.pickup_point : formData.address.trim(),
            city: area, area,
            landmark: pickup ? null : formData.landmark.trim(),
            lat: pickup ? null : lat, lng: pickup ? null : lng
          },
          guestEmail: !token || channel !== 'web' ? formData.email.trim() : undefined,
          notes: formData.notes.trim() || null,
          couponCode: couponApplied || undefined
        })
      })
      order = result?.order
      if (!confirmedOrder(order, expected, formData.paymentMethod)) {
        throw new Error('We could not verify the order details. Contact the store before ordering again.')
      }
    } catch (error) {
      if (error.status === 409 && /already placed/i.test(error.message)) {
        setDuplicate(true)
      } else if (error.status === 409) {
        removeCoupon()
        cartStore.syncWithBackend()
      }
      setRefresh(n => n + 1)
      setStep(1)
      submittingRef.current = false
      setBusy(false)
      setOrderError(error.message || 'Check your confirmation before trying again.')
      return
    }

    // A verified order must never be resubmitted because a post-checkout action failed.
    sessionStorage.removeItem(attemptKey)
    const unchanged = getToken() === token && !cartStore.isPending() && cartSignature(cartStore.getCart()) === snapshot
    const cleared = unchanged && await cartStore.clearCart().catch(() => false)
    const warning = cleared ? '' : 'Order received. The cart changed or could not be cleared. Check it before ordering again.'
    if (channel !== 'web') return navigate('/admin/delivery', { replace: true, state: { warning } })
    const tracking = '/track-order?order=' + order.orderNumber
    const state = { warning, orderNumber: order.orderNumber }
    if (['whatsapp', 'bank_transfer'].includes(order.paymentMethod)) {
      state.whatsappUrl = getCheckoutOrderUrl({
        orderNumber: order.orderNumber, paymentMethod: order.paymentMethod, items: cart, ...expected
      }, chat)
    }
    navigate(tracking, { replace: true, state })
    if (order.paymentMethod === 'sentoo') {
      try {
        await paySentoo(order.id)
      } catch (error) {
        navigate(tracking, { replace: true, state: { ...state, paymentError: error.message } })
      }
    }
  }

  const deliveryNotice = !delivery.available && !delivery.isLoading && !busy && (
    <div role="alert" style={{ background: '#fff7ea', padding: 18, borderRadius: 10, marginBottom: 16 }}>
      <p>Online checkout is temporarily unavailable. Please try again or ask us on WhatsApp.</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 12 }}>
        <button type="button" className="btn-outline" disabled={delivery.isFetching}
          onClick={() => { delivery.refetch(); setRefresh(n => n + 1); setStep(1); setOrderError('') }}>Retry</button>
        <a className="btn-whatsapp" href={cart.length && cartStore.isReady() ? getCartOrderUrl(cart, total, chat) : getGeneralQuestionUrl(chat)}
          target="_blank" rel="noopener noreferrer">Ask on WhatsApp ↗</a>
      </div>
    </div>
  )

  if (!cart.length && !busy && cartStore.isPending()) {
    return <p role="status" style={{ textAlign: 'center', padding: 48 }}>Checking your cart…</p>
  }

  if (!cart.length && !busy && cartStore.getError()) {
    return (
      <section style={{ textAlign: 'center', padding: 48 }}>
        {deliveryNotice}
        <p role="alert">{cartStore.getError()}</p>
        <button type="button" className="btn-outline" onClick={() => cartStore.syncWithBackend()}>Refresh cart</button>
      </section>
    )
  }

  if (cart.length === 0 && !busy) {
    return (
      <section style={{ padding: '100px 0', background: 'var(--cream-bg)', textAlign: 'center', minHeight: '60vh' }}>
        {deliveryNotice}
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
              {deliveryNotice}
              {delivery.isLoading && <p role="status">Checking checkout availability…</p>}
              {!pickup && step > 1 && !busy && !run && <p role="alert">
                This delivery time is no longer available.{' '}
                <button type="button" className="btn-outline" onClick={() => setStep(1)}>Review pickup and delivery</button>
              </p>}
              {orderError && <p role="alert" style={{ color: '#a32b21', padding: 12 }}>{orderError}</p>}
              {duplicate && <p><Link to="/track-order">Check an existing order</Link>{' '}
                <button type="button" className="btn-outline" onClick={startNewOrder}>Start a separate order</button>
              </p>}
              {!busy && !cartStore.isReady() && <p role="status" style={{ marginBottom: 16 }}>
                {cartStore.isPending() ? 'Checking your cart…' : <>
                  {cartStore.getError() || 'Check product availability and quantities before placing your order.'}{' '}
                  <button type="button" className="btn-outline" onClick={() => cartStore.syncWithBackend()}>Refresh cart</button>{' '}
                  <span>Use the cart icon to review quantities.</span>
                </>}
              </p>}
              {step === 1 && (
                <div style={{ background: 'var(--white)', padding: '30px', borderRadius: '10px' }}>
                  <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: '24px', marginBottom: '25px' }}>
                    Contact Information
                  </h2>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 145px), 1fr))', gap: '20px' }}>
                    <div>
                      <label htmlFor="checkout-firstName" style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>First Name *</label>
                      <input type="text" id="checkout-firstName" name="firstName" value={formData.firstName} onChange={handleChange} required
                        style={{ width: '100%', padding: '12px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }} />
                    </div>
                    <div>
                      <label htmlFor="checkout-lastName" style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Last Name *</label>
                      <input type="text" id="checkout-lastName" name="lastName" value={formData.lastName} onChange={handleChange} required
                        style={{ width: '100%', padding: '12px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }} />
                    </div>
                  </div>

                  <div style={{ marginTop: '20px' }}>
                    <label htmlFor="checkout-email" style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Email *</label>
                    <input type="email" id="checkout-email" name="email" value={formData.email} onChange={handleChange} required
                      style={{ width: '100%', padding: '12px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }} />
                  </div>

                  <div style={{ marginTop: '20px' }}>
                    <label htmlFor="checkout-phone" style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Phone (WhatsApp) *</label>
                     {user?.role==='admin' && <label>Origen de la venta<select value={channel} onChange={e=>setChannel(e.target.value)}>
                      {['web','WhatsApp','Instagram','Facebook','Direct'].map(k=><option key={k}>{k}</option>)}
                    </select></label>}
                    <input type="tel" id="checkout-phone" name="phone"  maxLength={21} title="7–15 digits, including country code" value={formData.phone} onChange={handleChange} required
                      style={{ width: '100%', padding: '12px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px' }}
                      placeholder="+5999 XXX XXXX" />
                  </div>


                  <h3 id="checkout-fulfilment" style={{ marginBlock:20 }}>How would you like to receive your order?</h3>
                  <div role="radiogroup" aria-labelledby="checkout-fulfilment" style={{display:'grid',gap:10}}>
                    {['pickup','delivery'].map(m=><label key={m} style={{padding:14,borderRadius:10,
                      border:mode===m?'2px solid #1B4D4F':'1px solid #ddd',
                      cursor:m==='delivery' && !homeDeliveryAvailable?'not-allowed':'pointer'}}>
                      <input type="radio" name="fulfilment" checked={mode===m}
                        disabled={m==='delivery' && !homeDeliveryAvailable}
                        aria-describedby={m==='delivery' && !homeDeliveryAvailable?'delivery-status':undefined}
                        onChange={()=>{
                        setMode(m)
                        setOrderError('')
                        setFormData(f=>({...f,paymentMethod:sentooEnabled && net>=1?'sentoo':m==='pickup'?'cod':'bank_transfer'}))
                      }} /> {m==='pickup'?'Free pickup · Retiro gratis':'Home delivery · Entrega a domicilio'}
                    </label>)}
                  </div>
                  {!homeDeliveryAvailable && <div style={{marginBlock:12}}>
                    <p id="delivery-status" role="status">
                      Home delivery is unavailable online. {pickup ? 'Pickup is free.' : 'Select free pickup to continue.'}
                      <br/><span lang="es">No hay reparto en línea. Puedes elegir el retiro gratis.</span>
                    </p>
                    <a href={whatsapp('Hi! Can I arrange home delivery? Please confirm availability and the delivery fee.',chat)}
                      target="_blank" rel="noopener noreferrer">Ask about delivery on WhatsApp ↗</a>
                  </div>}
                  <p>Discreet packaging · Empaque discreto</p>
                  {!pickup && homeDeliveryAvailable && <div style={{display:'grid',gap:10,marginTop:16}}>
                    <label>Street & house number · Dirección</label>
                    <AddressAutocomplete value={formData.address} required
                      onChange={address=>setFormData(f=>({...f,address,lat:null,lng:null}))}
                      onPick={p=>setFormData(f=>({...f,address:p.street,lat:p.lat,lng:p.lng}))}/>
                    <label>Landmark · Referencia
                      <input required name="landmark" value={formData.landmark} onChange={handleChange}
                        style={{padding:12,width:'100%'}} />
                    </label>
                    <p>Mark your entrance to check coverage and price. · Marca la entrada para calcular el envío.</p>
                    <label>WhatsApp · leave blank if same as phone
                      <input type="tel" name="whatsapp" maxLength={21} value={formData.whatsapp} onChange={handleChange}/>
                    </label>
                    <DestinationMap address={formData} onPick={(lat,lng)=>setFormData(f=>({...f,lat,lng}))}/>
                    {!needsQuote && selectedZone && <strong>{area} · XCG {deliveryFee.toFixed(2)}</strong>}
                    {quote && !quote.error && lat && !selectedZone && <p role="status">Outside confirmed coverage. · Zona por confirmar.</p>}
                  </div>}
                  {(pickup || homeDeliveryAvailable) && <div style={{display:'grid',gap:10,marginTop:18}}>
                    {pickup && quote?.policy?.address && <p>Free by appointment · Previa coordinación<br/><a href={mapLink({street:quote.policy.address})} target="_blank" rel="noreferrer">{quote.policy.address} ↗</a><br/>Wait for the ready message before collecting.</p>}
                    {windows.length>0 && <strong>Next available · Próximo horario<br/>{windows[0].day} · {windows[0].window_label}</strong>}
                    {!quote ? <p>Checking availability…</p> : quote.error ? <p>Calendar unavailable</p> :
                      coordinatePickup ? <p role="status">We’ll contact you to arrange pickup. <span lang="es">Te contactaremos para acordar la recogida.</span></p> : windows.length ? <label>Choose a time · Horario de Curaçao
                        <select required value={runId} onChange={e=>setRunId(e.target.value)}
                          style={{padding:12,width:'100%',marginTop:8}}>
                          <option value="">Select date and time</option>
                          {windows.map(r=><option key={r.id} value={r.id}>{r.day} · {r.window_label} {r.pickup_point}</option>)}
                        </select>
                      </label> : (pickup || selectedZone) && <p role="status">No available times · Sin horarios disponibles</p>}
                    {run && <div style={{background:'var(--cream-bg)',padding:14}}>
                      <strong>{run.pickup_point || formData.address}</strong>
                      {!coordinatePickup && <p>Request subject to store confirmation. Booking closes · Cierre {run.cutoff}</p>}
                    </div>}
                    {!coordinatePickup && !windows.length && quote && (pickup || lat || quote.error) && <>
                      <button type="button" className="btn-outline" onClick={()=>{ delivery.refetch(); setRefresh(n=>n+1) }}>Refresh times</button>
                      <a className="btn-whatsapp" target="_blank" rel="noreferrer"
                        href={whatsapp('Please confirm '+mode+' availability and price for '+(pickup?'pickup':formData.address)+' · XCG '+net.toFixed(2),chat)}>
                        To be confirmed by WhatsApp ↗</a>
                    </>}
                  </div>}
                  <button disabled={!canProceed} type="submit" className="btn-shop" style={{ width: '100%', marginTop: '30px', padding: '15px' }}>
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
                    {PAYMENT_METHODS.filter(m => m.enabled && (pickup || m.id !== 'cod') && (m.id !== 'sentoo' || canUseSentoo)).map(method => (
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
                    <HoldNotice method={formData.paymentMethod}/>
                    <label htmlFor="checkout-notes" style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Order Notes (optional)</label>
                    <textarea id="checkout-notes" name="notes" value={formData.notes} onChange={handleChange}
                      style={{ width: '100%', padding: '12px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '14px', minHeight: '80px' }}
                      placeholder="Any special instructions..." />
                  </div>

                  <div style={{ display: 'flex', gap: '15px', marginTop: '30px' }}>
                    <button type="button" disabled={busy || checkingCoupon} onClick={() => setStep(1)} className="btn-outline" style={{ flex: 1, paddingInline: 8 }}>
                      Back
                    </button>
                    <button disabled={!canProceed} type="submit" className="btn-shop" style={{ flex: 2, paddingInline: 8 }}>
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
                        : formData.paymentMethod === 'cod' ? 'Cash at pickup' : PAYMENT_METHODS.find(m => m.id === formData.paymentMethod)?.name}
                    </p>
                    <HoldNotice method={formData.paymentMethod}/>
                  </div>

                  <div style={{ display: 'flex', gap: '15px', marginTop: '30px' }}>
                    <button type="button" disabled={busy || checkingCoupon} onClick={() => setStep(2)} className="btn-outline" style={{ flex: 1, paddingInline: 8 }}>
                      Back
                    </button>
                    <button disabled={!canProceed} type="submit" className="btn-shop" style={{ flex: 2, paddingInline: 8 }}>
                      {busy ? 'Confirming order…' : formData.paymentMethod === 'whatsapp' ? 'Place order and continue to WhatsApp' : 'Place Order'}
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
                        style={{ width: '100%', height: '100%', objectFit: 'contain', borderRadius: '5px' }} />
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
                      {(item.ref || item.size || item.color) && (
                        <p style={{ fontSize: '11px', color: 'var(--dark-warmth)' }}>
                          {[item.ref, item.size, item.color].filter(Boolean).join(' · ')}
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
                    <button type="button" aria-label="Remove coupon" disabled={busy || checkingCoupon} onClick={removeCoupon} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '14px', color: '#c0392b' }}>
                      <i className="fas fa-times"></i>
                    </button>
                  </div>
                ) : (
                  <div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <input type="text" aria-label="Coupon code" maxLength={50} disabled={busy || checkingCoupon} value={couponCode} onChange={e => setCouponCode(e.target.value)}
                        placeholder="Coupon code" onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), applyCoupon())}
                        style={{ flex: 1, minWidth: 0, padding: '10px', border: '1px solid var(--border)', borderRadius: '5px', fontSize: '13px' }}
                      />
                      <button type="button" disabled={busy || checkingCoupon || !cartStore.isReady() || !couponCode.trim()} onClick={applyCoupon} className="btn-outline" style={{ padding: '10px 15px', fontSize: '13px', whiteSpace: 'nowrap' }}>
                        {checkingCoupon ? 'Checking…' : 'Apply'}
                      </button>
                    </div>
                    {couponError && <p role="alert" style={{ fontSize: '12px', color: '#c0392b', marginTop: '5px' }}>{couponError}</p>}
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
                  <span>{needsQuote ? (!homeDeliveryAvailable || selectedZone ? 'Unavailable' : 'Confirm pin') : deliveryFee === 0 ? 'FREE' : `XCG ${deliveryFee.toFixed(2)}`}</span>
                </div>
                {couponDiscount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px', color: '#3D7A5F' }}>
                    <span>Discount</span>
                    <span>-XCG {couponDiscount.toFixed(2)}</span>
                  </div>
                )}
                {!needsQuote && selectedZone?.free_enabled && net < zoneThreshold && (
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
