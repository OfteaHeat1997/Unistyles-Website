import { useState, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { authHeaders } from '../utils/delivery'
import { orderIdPattern, verifiedPaymentState } from '../utils/checkout'

export default function PaymentCallback() {
  const [params] = useSearchParams()
  const orderId = params.get('orderId')
  const [ref] = useState(() => params.get('ref'))
  const [order, setOrder] = useState(null)
  const [status, setStatus] = useState('pending')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    if (ref) history.replaceState(history.state, '', location.pathname + '?orderId=' + encodeURIComponent(orderId || ''))
    const controller = new AbortController()
    const { signal } = controller
    let timer
    let remaining = 30
    setOrder(null)
    setStatus('pending')
    async function check() {
      try {
        if (!orderIdPattern.test(orderId)) throw new Error()
        // Only a verified server response can confirm payment.
        const path = '/api/payments/' + encodeURIComponent(orderId) + '/sentoo-status'
        let res = await fetch(path, { headers: authHeaders(), cache: 'no-store', signal })
        const limited = [401, 403].includes(res.status) && orderIdPattern.test(ref)
        if (limited) {
          res = await fetch(path, { headers: { 'X-Payment-Return': ref }, cache: 'no-store', signal })
        }
        if (!res.ok) throw new Error()
        const data = await res.json()
        if (signal.aborted) return
        const state = verifiedPaymentState(data, { limited })
        if (state === 'error') throw new Error()
        setStatus(state)
        setOrder(data)
        if (state === 'pending' && --remaining > 0) timer = setTimeout(check, 10000)
      } catch {
        if (!signal.aborted) setStatus('error')
      }
    }
    check()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [orderId, retry, ref])

  const paid = status === 'success'
  const failed = status === 'failed' || status === 'closed'
  return <section style={{ maxWidth: 560, margin: '70px auto', padding: 28, textAlign: 'center', lineHeight: 1.8 }}>
    <h1 aria-live="polite">{status === 'error' ? 'Unable to verify payment' : paid ? 'Payment successful' :
      status === 'closed' ? 'Payment closed' : failed ? 'Payment unsuccessful' : 'Checking your payment'}</h1>
    <p>{order?.orderNumber}</p>
    <p>{paid ? 'Check your order for pickup or delivery updates.' :
      failed ? 'Check your order before retrying payment.' :
      'Payment has not been confirmed. Check again before placing another order.'}</p>
    <div style={{ display:'grid', gap:12, marginTop:20 }}>
      {!paid && !failed && orderIdPattern.test(orderId) && <button className="btn-outline" onClick={() => setRetry(n => n + 1)}>Check again</button>}
      {order && !order.orderNumber
        ? <p>If you received a private order link, open it to check your order. You can also <Link to="/track-order">track the order in your checkout browser</Link> or <Link to="/contact">contact the store</Link>.</p>
        : <Link className="btn-shop" to={order ? '/track-order?order=' + order.orderNumber : '/track-order'}>Track order</Link>}
    </div>
  </section>
}
