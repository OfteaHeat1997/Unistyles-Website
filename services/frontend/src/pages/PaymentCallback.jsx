import { useState, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { authHeaders } from '../utils/delivery'

export default function PaymentCallback() {
  const [params] = useSearchParams()
  const orderId = params.get('orderId')
  const [ref]=useState(()=>params.get('ref'))
  const [order, setOrder] = useState(null)
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    if(ref) history.replaceState(history.state,'',location.pathname+'?orderId='+encodeURIComponent(orderId))
    let stopped = false
    let timer
    let remaining = 30
    async function check() {
      try {
        if (!orderId) throw new Error()
        // Only our API can confirm payment. Never use the bank's redirect parameters.
        let res = await fetch('/api/payments/' + encodeURIComponent(orderId) + '/sentoo-status',
          { headers: authHeaders(), cache: 'no-store' })
        if(res.status===403 && ref) res=await fetch('/api/payments/'+encodeURIComponent(orderId)+'/sentoo-status',
          {headers:{'X-Payment-Return':ref},cache:'no-store'})
        if (!res.ok) throw new Error()
        const data = await res.json()
        if (stopped) return
        setError(false)
        setOrder(data)
        if (data.paymentStatus === 'pending' && --remaining > 0) timer = setTimeout(check, 10000)
      } catch {
        if (!stopped) setError(true)
      }
    }
    check()
    return () => { stopped = true; clearTimeout(timer) }
  }, [orderId, retry])

  const paid = order?.paymentStatus === 'paid'
  const failed = ['failed', 'cancelled'].includes(order?.paymentStatus)
  return <section style={{ maxWidth: 560, margin: '70px auto', padding: 28, textAlign: 'center', lineHeight: 1.8 }}>
    <h1 aria-live="polite">{error ? 'Unable to verify payment' : paid ? 'Payment successful' :
      failed ? 'Payment unsuccessful' : 'Checking your payment'}</h1>
    <p>{order?.orderNumber}</p>
    <p>{paid ? 'Track your order for your delivery date and time.' :
      failed ? 'Check your order before retrying payment.' :
      'Payment has not been confirmed. Check again before placing another order.'}</p>
    <div style={{ display:'grid', gap:12, marginTop:20 }}>
      {!paid && !failed && <button className="btn-outline" onClick={() => setRetry(n => n + 1)}>Check again</button>}
      {order && !order.orderNumber?<p>Abre el enlace privado de tu pedido para ver la entrega.</p>:<Link className="btn-shop" to={order ? '/track-order?order=' + order.orderNumber : '/track-order'}>Track order</Link>}
    </div>
  </section>
}
