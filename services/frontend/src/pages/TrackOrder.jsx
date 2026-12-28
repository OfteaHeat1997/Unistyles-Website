import {useStoreContact} from '../hooks/useStoreContact'
import DeliveryProgress,{states} from '../components/DeliveryProgress'
import DestinationMap from '../components/DestinationMap'
import { authHeaders, mapLink, paySentoo, whatsapp } from '../utils/delivery'
import { useState, useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { orderNumberPattern } from '../utils/checkout'
import { historyLabel, scheduleNote } from '../utils/fulfilmentMessages'
function TrackOrder() {
  const {chat}=useStoreContact()
  const { state, search, hash } = useLocation()
  const initial = (new URLSearchParams(search).get('order') || '').trim().toUpperCase()
  const [orderNumber, setOrderNumber] = useState(initial)
  const [paying, setPaying] = useState(false)
  const [order, setOrder] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const [query,setQuery]=useState(initial)
  const [refresh,setRefresh]=useState(0)
  const [issue,setIssue]=useState('missing')
  const [receipt,setReceipt]=useState(()=>new URLSearchParams(hash.slice(1)).get('receipt'))
  const [offline,setOffline]=useState(false)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    setOrderNumber(initial)
    setQuery(initial)
    setReceipt(new URLSearchParams(hash.slice(1)).get('receipt'))
  }, [initial, hash])
  async function consent(accept){
    if (saving || order?.readOnly) return
    setSaving(true)
    try {
      const result=await fetch('/api/orders/'+order.id+'/redelivery',{method:'POST',
        headers:{...authHeaders(),'Content-Type':'application/json'},body:JSON.stringify({accept,amount:Number(order.retryFee)})})
      if(!result.ok) throw new Error()
      setRefresh(n=>n+1)
    } catch {setError('Please refresh and check the redelivery amount.')} finally { setSaving(false) }
  }

  const handleSubmit=e=>{
    e.preventDefault()
    const next = orderNumber.trim().toUpperCase()
    if (!orderNumberPattern.test(next)) return setError('Use the order number in the format UNI-260323-0001.')
    if (query !== next) setReceipt(null)
    setQuery(next)
    setRefresh(n=>n+1)
  }

  useEffect(()=>{
    setOrder(null)
    setError('')
    setOffline(false)
    if (!query) { setLoading(false); return }
    if (!orderNumberPattern.test(query)) {
      setLoading(false)
      setError('Use the order number in the format UNI-260323-0001.')
      return
    }
    let stopped=false, timer
    setLoading(true)

    async function check(){
      try {
        const headers=authHeaders()
        if(receipt) headers['X-Receipt']=receipt
        const res=await fetch('/api/orders/track/'+encodeURIComponent(query),{headers,cache:'no-store'})
        const data=await res.json()
        if(stopped) return
        if(res.status>=500 || res.status===429) throw Error()
        if(!res.ok) {
          setOrder(null)
          setOffline(false)
          setError(data?.error || 'Check your private link or sign in.')
          return
        }
        if (data?.orderNumber !== query || !Number.isFinite(data.total)) {
          setOrder(null)
          setError('The store could not verify the order details. Please try again.')
          return
        }
        if(receipt){
          history.replaceState(history.state,'',location.pathname+location.search)
          setReceipt(null)
        }
        setOffline(false)
        setOrder(data)
        setError('')
        if(!['cancelled','delivered'].includes(data.status)) timer=setTimeout(check,20000)
      } catch {
        if(!stopped){setOffline(true);timer=setTimeout(check,10000)}
      } finally { if(!stopped) setLoading(false) }
    }
    check()
    return ()=>{stopped=true; clearTimeout(timer)}
  },[query,refresh,receipt])

  async function report(){
    if (saving || order?.readOnly) return
    setSaving(true)
    try {
      const result=await fetch('/api/orders/'+order.id+'/issue',{method:'POST',
        headers:{...authHeaders(),'Content-Type':'application/json'},body:JSON.stringify({issue})})
      if(!result.ok) throw new Error()
      setRefresh(n=>n+1)
    } catch {setError('Could not send your report. Contact the store.')} finally { setSaving(false) }
  }

  const active = order && !['cancelled', 'delivered'].includes(order.status)
  const note = scheduleNote(order)
  const retryLabels={proposed:'Pendiente de tu decisión',accepted:'Aceptado',declined:'Rechazado',paid:'Pagado',waived:'Sin cargo'}
  const unpaid = !order?.readOnly && active && ['pending', 'failed', 'pending_delivery'].includes(order.paymentStatus)
  const fromCheckout = state?.orderNumber === order?.orderNumber ? state : null
  const checkoutMessage = /^https:\/\/wa\.me\/\d{10,15}\?text=/.test(fromCheckout?.whatsappUrl)
    ? fromCheckout.whatsappUrl : null

  return (
    <>
      <section style={{padding:'22px 14px',minHeight:'60vh',background:'#faf7f3'}}>
        <div style={{maxWidth:540,margin:'auto'}}>
          {!order && <>
          <h1 style={{fontSize:26}}>Sigue tu pedido</h1>
          <p>Si recibiste un enlace privado, ábrelo. También puedes buscar tu pedido desde el navegador que usaste al comprar o con tu cuenta. <Link to="/contact">Pide ayuda a la tienda</Link>.</p>
          {offline && <p>Sin conexión. Reintentando…</p>}
          <form onSubmit={handleSubmit} style={{ display: 'flex', gap: '10px', marginBottom: '30px' }}>
            <input
              type="text" aria-label="Order number"
              value={orderNumber}
              onChange={(e) => setOrderNumber(e.target.value)}
              placeholder="UNI-260323-0001"
              style={{ flex: 1, minWidth: 0, padding: '14px 10px', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '15px' }}
              required
            />
            <button type="submit" className="btn-shop" style={{ padding: '14px 25px' }} disabled={loading}>
              {loading ? 'Checking...' : 'Track'}
            </button>
          </form></>}

          {error && (
            <div role="alert" style={{ background: 'var(--error-bg)', color: 'var(--error)', padding: '15px', borderRadius: '8px', marginBottom: '20px' }}>
              {error}
            </div>
          )}

          {order && (
            <div style={{background:'white',padding:16,borderRadius:18,boxShadow:'0 8px 26px #6543210a'}}>
              {fromCheckout?.warning && <p role="alert">{fromCheckout.warning}</p>}
              <DeliveryProgress order={order} offline={offline}/>
              {order.readOnly && <p>Este enlace es de solo lectura. Si compraste con una cuenta, <Link to="/login">inicia sesión con esa cuenta</Link> para gestionar el pedido.</p>}
              <div style={{ display:'grid', gap:12, lineHeight:1.55 }}>
                <strong>Pago · {{paid:'Confirmado',pending_delivery:'Al recoger',pending:'Pendiente',failed:'Fallido',cancelled:'Cancelado',refunded:'Reembolsado'}[order.paymentStatus]}
                  {order.total != null && ' · XCG ' + order.total.toFixed(2)}</strong>
                {unpaid && order.paymentMethod === 'sentoo' &&
                  <>{fromCheckout?.paymentError && <p role="alert">{fromCheckout.paymentError}</p>}
                  <button disabled={paying} className="btn-shop" onClick={async () => {
                    setPaying(true)
                    try { await paySentoo(order.id) } catch (err) { setError(err.message); setPaying(false) }
                  }}>Continue with Sentoo</button></>}
                {unpaid && ['bank_transfer','whatsapp'].includes(order.paymentMethod) &&
                  <a className="btn-whatsapp" href={checkoutMessage || whatsapp('Please confirm payment details for ' + order.orderNumber + ', XCG ' + order.total.toFixed(2),chat)} target="_blank" rel="noreferrer">
                    {order.paymentMethod === 'bank_transfer' ? 'Pedir datos bancarios · usa el número de pedido como referencia' : 'Confirm order via WhatsApp'} ↗
                  </a>}
                {order.reservedUntil && unpaid && <p>Payment hold until · Reserva hasta {new Date(order.reservedUntil).toLocaleString('en-GB',{timeZone:'America/Curacao'})} (Curaçao)</p>}
                {active && order.code && <div style={{background:'#edf5f2',padding:14,borderRadius:8}}>
                  <p>Receipt code · {order.fulfilment === 'pickup' ? 'Código de recogida' : 'Código de entrega'}</p>
                  <strong style={{letterSpacing:5,fontSize:22}}>{order.code}</strong>
                  <p>Share only when receiving the package. · Compártelo solo al recibir.</p>
                </div>}
                {order.issue ? <p>Recibimos tu reporte</p> : !order.readOnly && order.status==='delivered' && <>
                  <select value={issue} onChange={e=>setIssue(e.target.value)} aria-label="Report a problem">
                    <option value="missing">Falta un artículo</option><option value="wrong">Artículo incorrecto</option>
                    <option value="defective">Defectuoso</option><option value="damaged">Dañado</option>
                    <option value="exchange">Solicitar cambio</option>
                  </select>
                  <button disabled={saving} className="btn-outline" onClick={report}>Reportar un problema</button>
                </>}
                 {order.retryState && <section>
                  <strong>Redelivery · Reentrega · XCG {order.retryFee} · {retryLabels[order.retryState]}</strong>
                  {!order.readOnly && order.retryState==='proposed' && <><p>Separate payment after acceptance. No automatic charge. · Sin cobro automático.</p>
                    <button disabled={saving} className="btn-shop" onClick={()=>consent(true)}>Accept fee · Aceptar cargo</button>
                    <button disabled={saving} className="btn-outline" onClick={()=>consent(false)}>Decline · Rechazar</button></>}
                </section>}
                {order.status==='processing' && order.stage && <strong>{order.stage==='assigned'?'Assigned to route · En ruta programada':'Prepared · Preparado'}</strong>}
                <details><summary>Historial del pedido</summary>
                  {order.history?.map((e,i)=><p key={i}>{new Date(e.recorded_at).toLocaleString('en-GB',{timeZone:'America/Curacao'})} · {historyLabel(order.fulfilment, e, states)} · {e.payment==='paid'?'Pagado':'Pago pendiente'} {retryLabels[e.retry_state]} {e.scheduled} {e.slot} {e.appointment?.slice(0,5)}</p>)}
                </details>
                {note && <p role="status">{note}</p>}
                {order.address && !order.driver && <DestinationMap address={order.address} />}
                {order.address && <a href={mapLink(order.address)} target="_blank" rel="noreferrer">
                  {order.fulfilment === 'pickup' ? 'Ver punto de recogida' : 'Ver destino'} · {order.address.street}, {order.address.area} ↗</a>}
              </div>
            </div>
          )}
        </div>
      </section>
    </>
  )
}

export default TrackOrder
