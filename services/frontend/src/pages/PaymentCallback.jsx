import { useState, useEffect, useRef } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { checkoutRequest, orderIdPattern, sentooLink, verifiedPaymentState } from '../utils/checkout'
import { getGeneralQuestionUrl } from '../utils/whatsapp'

const messages = {
  loading: ['Checking payment', 'Please wait while we check the payment with the store.'],
  success: ['Payment confirmed', 'The store has verified your payment.'],
  pending: ['Payment pending', 'We will check automatically for up to five minutes. You can also check again here.'],
  paused: ['Payment still pending', 'Automatic checks have paused. Check again here or contact us with your order number.'],
  failed: ['Payment not completed', 'You can retry payment for the same order.'],
  closed: ['Order closed', 'This order is no longer awaiting payment. Contact the store if you have a question.'],
  error: ['Payment status unavailable', 'We could not verify your payment. Check again before trying to pay.']
}

function PaymentCallback() {
  const [params] = useSearchParams()
  const orderId = params.get('orderId')
  return <PaymentCheck key={orderId} orderId={orderId} />
}

function PaymentCheck({ orderId }) {
  const { state, pathname, search } = useLocation()
  const navigate = useNavigate()
  const start = useRef(state?.start === true)
  const [data, setData] = useState(null)
  const [status, setStatus] = useState('loading')
  const [message, setMessage] = useState('')
  const [run, setRun] = useState(0)
  const valid = orderIdPattern.test(orderId)
  const number = data?.orderNumber || state?.orderNumber
  const [title, detail] = messages[status]
  const link = ['pending', 'paused'].includes(status) && sentooLink(data?.paymentUrl)
  const retry = ['pending', 'paused', 'failed'].includes(status) && data?.canRetry

  useEffect(() => {
    if (!valid) {
      setStatus('error')
      setMessage('An order identifier is required. Check your confirmation or contact us.')
      return
    }
    let stopped = false
    let busy = false
    let timer
    let socket
    const controller = new AbortController()
    const deadline = Date.now() + 5 * 60 * 1000
    const stop = () => {
      stopped = true
      clearTimeout(timer)
      controller.abort()
      socket?.disconnect()
    }

    async function check() {
      if (busy || stopped) return
      clearTimeout(timer)
      busy = true
      try {
        const response = await checkoutRequest('payments/' + orderId + '/sentoo-status', { signal: controller.signal })
        if (stopped) return
        const verified = verifiedPaymentState(response)
        setData(response)
        setMessage('')
        if (start.current && (verified === 'pending' || verified === 'failed')) {
          start.current = false
          // Replace the one-time navigation flag before leaving the store. Back or reload only verifies.
          navigate(pathname + search, { replace: true, state: { orderNumber: response.orderNumber, warning: state?.warning } })
          const active = response.canRetry ? await checkoutRequest('payments/sentoo', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId }), signal: controller.signal
          }) : response
          if (stopped) return
          const url = sentooLink(active.paymentUrl)
          if (!url) throw new Error('Payment could not be opened. Check the status of this order again.')
          setData(active)
          setStatus('pending')
          window.location.assign(url)
          return
        }
        if (verified !== 'pending') {
          setStatus(verified)
          stop()
          return
        }
        if (Date.now() >= deadline) {
          setStatus('paused')
          stop()
          return
        }
        setStatus('pending')
        timer = setTimeout(check, 10000)
      } catch (error) {
        if (stopped) return
        start.current = false
        setMessage(error.message || '')
        setStatus('error')
        stop()
      } finally { busy = false }
    }

    check()
    // A socket event only prompts a new server check. Neither the event nor the URL can confirm payment.
    import('socket.io-client').then(({ io }) => {
      if (stopped) return
      socket = io(window.location.origin, { path: '/ws', reconnectionAttempts: 2 })
      socket.on('connect', () => socket.emit('join-order', orderId))
      socket.on('payment-update', check)
    }).catch(() => {})
    return stop
  }, [orderId, run, valid])

  const restart = begin => {
    start.current = begin
    setStatus('loading')
    setMessage('')
    setRun(previous => previous + 1)
  }

  return (
    <section style={{ padding: '80px 20px', background: 'var(--cream-bg)', minHeight: '60vh' }}>
      <div style={{ maxWidth: 560, margin: '0 auto', padding: '36px 22px', borderRadius: 12, textAlign: 'center', background: 'white' }}>
        <h1 role="status" style={{ fontFamily: "'Playfair Display', serif", marginBottom: 16 }}>{title}</h1>
        {number && <p style={{ marginBottom: 12, fontWeight: 600 }}>Order {number}</p>}
        {state?.warning && <p role="alert">{state.warning}</p>}
        <p style={{ marginBottom: 20 }}>{message || detail}</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'center' }}>
          {link && <a className="btn-shop" href={link}>Continue on Sentoo</a>}
          {retry && <button className="btn-shop" onClick={() => restart(true)}>Retry payment</button>}
          {valid && !['loading', 'success', 'closed'].includes(status) && (
            <button type="button" className="btn-outline" onClick={() => restart(false)}>Check again</button>
          )}
          <Link className="btn-outline" to={'/track-order' + (number ? '?orderNumber=' + encodeURIComponent(number) : '')}>Track Order</Link>
          <Link className="btn-outline" to="/">Continue Shopping</Link>
          {!['loading', 'success'].includes(status) && <a href={getGeneralQuestionUrl()} target="_blank" rel="noopener noreferrer">Contact us</a>}
        </div>
      </div>
    </section>
  )
}

export default PaymentCallback
