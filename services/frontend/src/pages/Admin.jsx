import { useState, useEffect, useRef } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

const nextStep = { confirmed: 'processing', processing: 'shipped', shipped: 'delivered' }
const pageSize = 20

async function adminRequest(path, token, options = {}) {
  const response = await fetch('/api/' + path, {
    ...options,
    cache: 'no-store',
    headers: {
      Authorization: 'Bearer ' + token,
      ...(options.body && { 'Content-Type': 'application/json' })
    }
  })
  const data = await response.json().catch(() => null)
  if (response.status === 401) throw new Error('Your session expired. Please sign in again.')
  if (response.status === 403) throw new Error('Admin access required')
  if (!response.ok || !data) throw new Error(data?.error || 'The request could not be completed. Please refresh and try again.')
  return data
}

function Pagination({ data, onPage }) {
  const pages = Math.max(1, data.totalPages)
  return (
    <nav aria-label="List pages" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 16, alignItems: 'center' }}>
      <button className="btn-small" disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}>Previous</button>
      <span role="status">{data.total} total · Page {data.page} of {pages}</span>
      <button className="btn-small" disabled={data.page >= pages} onClick={() => onPage(data.page + 1)}>Next</button>
    </nav>
  )
}

const manualMethods = {
  bank_transfer: 'Bank transfer',
  whatsapp: 'WhatsApp',
  cod: 'Cash on delivery'
}

function canRecordReceipt(order) {
  const { status, paymentStatus, paymentMethod, payment } = order
  if (!payment || payment.method !== paymentMethod || payment.status !== paymentStatus) return false
  const total = exactAmount(order.total)
  if (!total || total === '0.00') return false
  if (paymentMethod === 'cod') {
    return ['pending_delivery', 'pending'].includes(paymentStatus) &&
      ['pending', 'confirmed', 'processing', 'shipped', 'delivered'].includes(status)
  }
  return ['bank_transfer', 'whatsapp'].includes(paymentMethod) && paymentStatus === 'pending' &&
    ['awaiting_payment', 'pending'].includes(status)
}

// Normalize the entered decimal without rounding fractions of a cent.
function exactAmount(value) {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(String(value ?? '').trim())
  if (!match) return null
  return match[1].replace(/^0+(?=\d)/, '') + '.' + (match[2] || '').padEnd(2, '0')
}

function receiptDetails(order, reference, amount) {
  if (!canRecordReceipt(order)) throw new Error('Refresh the order and check its payment status.')
  const trimmed = reference.normalize('NFKC').trim().replace(/ +/g, ' ')
  if (!/^[\p{L}\p{N} ._:#/-]{3,100}$/u.test(trimmed) || !/[\p{L}\p{N}]/u.test(trimmed)) {
    throw new Error('Use 3 to 100 characters with at least one letter or number. Spaces and . _ : # / - are allowed.')
  }
  const exact = exactAmount(amount)
  if (!exact || exact === '0.00' || exact !== exactAmount(order.total)) {
    throw new Error('Enter the exact order total in XCG, with up to two decimal places.')
  }
  return { reference: trimmed, paymentMethod: order.paymentMethod, amount: exact }
}

async function confirmReceipt(order, receipt, token) {
  if (receipt.paymentMethod !== order.paymentMethod) throw new Error('The payment method changed. Reload the order.')
  const body = receiptDetails(order, receipt.reference, receipt.amount)
  const result = await adminRequest('admin/orders/' + encodeURIComponent(order.id) + '/confirm-payment', token, {
    method: 'POST', body: JSON.stringify(body)
  })
  const updated = result.order
  if (updated?.id !== order.id || updated.order_number !== order.orderNumber ||
      updated.payment_method !== order.paymentMethod || updated.payment_status !== 'paid' ||
      exactAmount(updated.total) !== body.amount || typeof result.alreadyConfirmed !== 'boolean') {
    throw new Error('Payment could not be verified. Reload the order before trying again.')
  }
  return result
}

function ReceiptForm({ order, onRecord, busy }) {
  const [reference, setReference] = useState('')
  const [amount, setAmount] = useState('')
  const [review, setReview] = useState(null)
  const [validation, setValidation] = useState('')
  const method = manualMethods[order.paymentMethod]

  function prepare(event) {
    event.preventDefault()
    if (busy || review) return
    try {
      setReview(receiptDetails(order, reference, amount))
      setValidation('')
    } catch (error) {
      setValidation(error.message)
    }
  }

  return (
    <form onSubmit={prepare} aria-labelledby="receipt-title" style={{ maxWidth: 520, marginTop: 24 }}>
      <fieldset disabled={busy} style={{ display: 'grid', gap: 12, padding: 18, border: '1px solid var(--border)', borderRadius: 8, minWidth: 0 }}>
        <legend id="receipt-title" style={{ fontWeight: 600, paddingInline: 6 }}>Record payment received</legend>
        <p>Verify the funds or cash received before recording a payment. This action does not collect money.</p>
        <p><strong>{method} · XCG {exactAmount(order.total)}</strong> · Order {order.orderNumber}</p>
        {review ? (
          <>
            <p style={{ overflowWrap: 'anywhere' }}>Receipt reference · <strong>{review.reference}</strong></p>
            <p>Confirm that you received <strong>XCG {review.amount}</strong> in full for this order.</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <button type="button" className="btn-small" onClick={() => setReview(null)}>Edit receipt</button>
              <button type="button" className="btn-small" onClick={() => onRecord(order, review)}>
                {busy ? 'Recording…' : 'Confirm receipt of XCG ' + review.amount}
              </button>
            </div>
          </>
        ) : (
          <>
            <label htmlFor="receipt-reference">Receipt or transaction reference (required)</label>
            <input id="receipt-reference" name="reference" type="text" required minLength={3} maxLength={100}
              autoComplete="off" value={reference} onChange={event => setReference(event.target.value)}
              style={{ width: '100%', padding: 10, border: '1px solid var(--border)', borderRadius: 4 }} />
            <label htmlFor="receipt-amount">Amount received in XCG (required)</label>
            <input id="receipt-amount" name="amount" inputMode="decimal" type="text" required maxLength={20}
              autoComplete="off" value={amount} onChange={event => setAmount(event.target.value)}
              style={{ width: '100%', padding: 10, border: '1px solid var(--border)', borderRadius: 4 }} />
            {validation && <p role="alert">{validation}</p>}
            <button type="submit" className="btn-small">Review payment</button>
          </>
        )}
      </fieldset>
    </form>
  )
}

function OrderDetail({ order, onUpdate, onRecord, busy, receiptSaved }) {
  const address = order.shippingAddress || {}
  const receiptMismatch = receiptSaved && (order.paymentStatus !== 'paid' || order.payment?.status !== 'paid')
  const canAdvance = order.paymentStatus === 'paid' ||
    (order.paymentMethod === 'cod' && order.paymentStatus === 'pending_delivery')
  const next = canAdvance && nextStep[order.status]
  const canCancel = ['pending', 'confirmed', 'awaiting_payment'].includes(order.status) &&
    ['pending', 'pending_delivery', 'failed', 'expired'].includes(order.paymentStatus)
  return (
    <section className="admin-orders">
      <h1>Order {order.orderNumber}</h1>
      <p>Order status · <strong>{order.status}</strong></p>
      <p>Payment · {manualMethods[order.paymentMethod] || order.paymentMethod} · <strong>{order.paymentStatus}</strong></p>
      {order.payment && <p>Latest transaction · <strong>{order.payment.status}</strong></p>}
      {receiptMismatch &&
        <p role="alert">The payment confirmation and the latest transaction do not match. Refresh the order before proceeding.</p>}
      <p>{address.name} {address.phone}</p>
      <p>{[address.street, address.area, address.city, address.landmark].filter(Boolean).join(', ')}</p>
      {order.deliveryDate && <p>Delivery · {order.deliveryDate.slice(0, 10)} {order.deliveryTimeSlot}</p>}
      {order.notes && <p>Notes · {order.notes}</p>}
      <div className="admin-table-wrapper">
        <table className="admin-table">
          <thead><tr><th>Product</th><th>Reference</th><th>Size</th><th>Colour</th><th>Qty</th><th>Unit price</th></tr></thead>
          <tbody>{order.items.map((line, index) => (
            <tr key={index}>
              <td>{line.name}</td><td>{line.sku || '—'}</td><td>{line.size || '—'}</td><td>{line.color || '—'}</td>
              <td>{line.quantity}</td><td>XCG {Number(line.price).toFixed(2)}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p><strong>Total · XCG {Number(order.total).toFixed(2)}</strong></p>
      {!receiptSaved && canRecordReceipt(order) && (
        <ReceiptForm key={order.id} order={order} onRecord={onRecord} busy={busy} />
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginTop: 16 }}>
        {!receiptMismatch && next && <button className="btn-small" disabled={busy} onClick={() => onUpdate(order, next)}>Mark as {next}</button>}
        {!receiptMismatch && canCancel && <button className="btn-small" disabled={busy} onClick={() => onUpdate(order, 'cancelled')}>Cancel order</button>}
      </div>
    </section>
  )
}

function UserDetail({ data, ownAccount, onRole, busy }) {
  const { user, orders } = data
  return (
    <section className="admin-users">
      <h1>{user.first_name} {user.last_name}</h1>
      <p>{user.email} · {user.phone || 'No phone on file'}</p>
      <p>Joined {new Date(user.created_at).toLocaleDateString()}</p>
      <p>Role · <strong>{user.is_admin ? 'Admin' : 'Customer'}</strong></p>
      {!ownAccount && typeof user.is_admin === 'boolean' &&
        <button className="btn-small" disabled={busy} onClick={() => onRole(user)}>
          {user.is_admin ? 'Remove admin access' : 'Grant admin access'}
        </button>}
      <h2 style={{ marginTop: 24 }}>Recent orders</h2>
      {!orders.length && <p>No orders yet.</p>}
      {orders.map(order => (
        <p key={order.id}>{order.order_number} · {order.status} · XCG {Number(order.total).toFixed(2)}</p>
      ))}
    </section>
  )
}

function Admin() {
  const { user, token, isAuthenticated, isAdmin, loading: authLoading } = useAuth()
  const navigate = useNavigate()
  const [activeTab, setActiveTab] = useState('dashboard')
  const [pages, setPages] = useState({ users: 1, orders: 1 })
  const [detailId, setDetailId] = useState(null)
  const [refresh, setRefresh] = useState(0)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [receiptNotice, setReceiptNotice] = useState(null)
  const recording = useRef(false)
  const canRead = !authLoading && isAuthenticated && isAdmin && !!token
  const path = activeTab === 'dashboard' ? 'admin/stats' : detailId
    ? (activeTab === 'users' ? 'admin/users/' : 'orders/') + encodeURIComponent(detailId)
    : 'admin/' + activeTab + '?page=' + pages[activeTab] + '&limit=' + pageSize
  const loading = !error && (result?.path !== path || result.refresh !== refresh)
  const data = result?.data
  const stats = activeTab === 'dashboard' ? data : null
  const users = data?.users || []
  const orders = data?.orders || []

  useEffect(() => {
    if (!canRead) return
    const controller = new AbortController()
    setError(null)
    setActionError(null)
    adminRequest(path, token, { signal: controller.signal }).then(payload => {
      if (!controller.signal.aborted) setResult({ path, data: payload, refresh })
    }).catch(err => {
      if (!controller.signal.aborted) setError(err.message)
    })
    return () => controller.abort()
  }, [path, token, canRead, refresh])

  useEffect(() => { setReceiptNotice(null) }, [detailId, activeTab])

  async function recordReceipt(order, receipt) {
    if (!canRead || busy || recording.current || order.id !== detailId) return
    recording.current = true
    setBusy(true)
    setActionError(null)
    try {
      const confirmed = await confirmReceipt(order, receipt, token)
      setReceiptNotice({
        id: order.id,
        message: confirmed.alreadyConfirmed
          ? 'This payment was already recorded. No duplicate was created.'
          : 'Payment received · XCG ' + receipt.amount + ' recorded for order ' + order.orderNumber + '.'
      })
      setRefresh(count => count + 1)
    } catch (err) {
      setActionError(err.message)
    } finally {
      recording.current = false
      setBusy(false)
    }
  }

  function showTab(tab) {
    setDetailId(null)
    setActiveTab(tab)
  }

  async function save(path, body, verify) {
    setBusy(true)
    setActionError(null)
    try {
      const confirmed = await adminRequest(path, token, { method: 'PUT', body: JSON.stringify(body) })
      if (!verify(confirmed)) throw new Error('The server did not confirm the change. Refresh before trying again.')
      setRefresh(count => count + 1)
    } catch (err) {
      setActionError(err.message)
    } finally {
      setBusy(false)
    }
  }

  function updateOrder(order, status) {
    const cancel = status === 'cancelled'
    const question = cancel
      ? 'Cancel ' + order.orderNumber + ' and restore its stock? The customer may be notified.'
      : 'Mark ' + order.orderNumber + ' as ' + status + '? The customer may be notified.'
    if (busy || !window.confirm(question)) return
    const id = encodeURIComponent(order.id)
    if (cancel) {
      save('orders/' + id + '/cancel', {}, result => result.status === 'cancelled' && result.orderNumber === order.orderNumber)
    } else {
      save('admin/orders/' + id, { status }, result => result.order?.id === order.id && result.order.status === status)
    }
  }

  function updateRole(account) {
    const isAdmin = !account.is_admin
    const question = isAdmin ? 'Grant full admin access to ' : 'Remove admin access from '
    if (busy || account.id === user.id || !window.confirm(question + account.email + '?')) return
    save('admin/users/' + encodeURIComponent(account.id), { isAdmin },
      result => result.user?.id === account.id && result.user.is_admin === isAdmin)
  }

  if (authLoading) return <p className="admin-loading" role="status">Loading…</p>
  if (!isAuthenticated || !token) return <Navigate to="/login" replace />
  if (!isAdmin) return <Navigate to="/" replace />

  if (error === 'Admin access required') {
    return (
      <div className="admin-page">
        <div className="container" style={{ padding: '100px 20px', textAlign: 'center' }}>
          <h1>Access Denied</h1>
          <p>You need admin privileges to access this page.</p>
          <button onClick={() => navigate('/')} className="btn btn-primary">
            Go Home
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="admin-page">
      <div className="admin-container">
        {/* Sidebar */}
        <aside className="admin-sidebar">
          <div className="admin-logo">
            <h2>Admin Panel</h2>
          </div>
          <nav className="admin-nav">
            <button
              className={`admin-nav-item ${activeTab === 'dashboard' ? 'active' : ''}`}
              disabled={busy} onClick={() => showTab('dashboard')}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="3" width="7" height="7" />
                <rect x="14" y="3" width="7" height="7" />
                <rect x="14" y="14" width="7" height="7" />
                <rect x="3" y="14" width="7" height="7" />
              </svg>
              Dashboard
            </button>
            <button
              className={`admin-nav-item ${activeTab === 'users' ? 'active' : ''}`}
              disabled={busy} onClick={() => showTab('users')}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
              Users
            </button>
            <button
              className={`admin-nav-item ${activeTab === 'orders' ? 'active' : ''}`}
              disabled={busy} onClick={() => showTab('orders')}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
                <line x1="3" y1="6" x2="21" y2="6" />
                <path d="M16 10a4 4 0 0 1-8 0" />
              </svg>
              Orders
            </button>
          </nav>
          <div className="admin-user">
            <span>Logged in as</span>
            <strong>{user?.firstName} {user?.lastName}</strong>
          </div>
        </aside>

        {/* Main Content */}
        <main className="admin-main">
          {receiptNotice && receiptNotice.id === detailId && activeTab === 'orders' &&
            <p role="status">{receiptNotice.message}{' '}
              <button className="btn-small" disabled={busy || loading} onClick={() => setRefresh(count => count + 1)}>Refresh details</button>
            </p>}
          {loading ? (
            <div className="admin-loading" role="status">Loading…</div>
          ) : error ? (
            <div className="admin-error" role="alert">
              {error}{' '}
              <button className="btn-small" onClick={() => setRefresh(count => count + 1)}>Retry</button>{' '}
              {detailId && <button className="btn-small" onClick={() => setDetailId(null)}>Back to list</button>}
            </div>
          ) : detailId ? (
            <>
              <button className="btn-small" disabled={busy} onClick={() => setDetailId(null)}>Back to {activeTab}</button>
              {busy && <p role="status">Saving…</p>}
              {actionError && <p role="alert">{actionError}{' '}
                <button className="btn-small" onClick={() => setRefresh(count => count + 1)}>Refresh details</button>
              </p>}
              {activeTab === 'users'
                ? <UserDetail data={data} busy={busy} ownAccount={data.user.id === user.id} onRole={updateRole} />
                : <OrderDetail order={data} busy={busy} onUpdate={updateOrder} onRecord={recordReceipt}
                    receiptSaved={receiptNotice?.id === detailId} />}
            </>
          ) : (
            <>
              {/* Dashboard Tab */}
              {activeTab === 'dashboard' && stats && (
                <div className="admin-dashboard">
                  <h1>Dashboard</h1>
                  <div className="stats-grid">
                    <div className="stat-card">
                      <div className="stat-icon users">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                          <circle cx="9" cy="7" r="4" />
                        </svg>
                      </div>
                      <div className="stat-info">
                        <span className="stat-label">Total Users</span>
                        <span className="stat-value">{stats.totalUsers}</span>
                      </div>
                    </div>
                    <div className="stat-card">
                      <div className="stat-icon orders">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
                          <line x1="3" y1="6" x2="21" y2="6" />
                        </svg>
                      </div>
                      <div className="stat-info">
                        <span className="stat-label">Total Orders</span>
                        <span className="stat-value">{stats.totalOrders}</span>
                      </div>
                    </div>
                    <div className="stat-card">
                      <div className="stat-icon revenue">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <line x1="12" y1="1" x2="12" y2="23" />
                          <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                        </svg>
                      </div>
                      <div className="stat-info">
                        <span className="stat-label">Paid order total</span>
                        <span className="stat-value">XCG {Number(stats.totalRevenue).toFixed(2)}</span>
                      </div>
                    </div>
                  </div>

                  {stats.ordersByStatus.length > 0 && (
                    <div className="orders-summary">
                      <h3>Orders by Status</h3>
                      <div className="status-pills">
                        {stats.ordersByStatus.map(item => (
                          <span key={item.status} className={`status-pill ${item.status}`}>
                            {item.status}: {item.count}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Users Tab */}
              {activeTab === 'users' && (
                <div className="admin-users">
                  <h1>Users</h1>
                  {users.length === 0 && <p>No users on this page.</p>}
                  <div className="admin-table-wrapper">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Name</th>
                          <th>Email</th>
                          <th>Phone</th>
                          <th>Role</th>
                          <th>Joined</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {users.map(u => (
                          <tr key={u.id}>
                            <td>{u.first_name} {u.last_name}</td>
                            <td>{u.email}</td>
                            <td>{u.phone || '-'}</td>
                            <td>{u.is_admin ? 'Admin' : 'Customer'}</td>
                            <td>{new Date(u.created_at).toLocaleDateString()}</td>
                            <td>
                              <button className="btn-small" aria-label={'View user ' + u.email} onClick={() => setDetailId(u.id)}>
                                View
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Orders Tab */}
              {activeTab === 'orders' && (
                <div className="admin-orders">
                  <h1>Orders</h1>
                  {orders.length === 0 ? (
                    <p>No orders yet.</p>
                  ) : (
                    <div className="admin-table-wrapper">
                      <table className="admin-table">
                        <thead>
                          <tr>
                            <th>Order #</th>
                            <th>Customer</th>
                            <th>Total</th>
                            <th>Payment</th>
                            <th>Status</th>
                            <th>Date</th>
                            <th>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {orders.map(order => (
                            <tr key={order.id}>
                              <td><strong>{order.order_number}</strong></td>
                              <td>
                                {[order.first_name, order.last_name].filter(Boolean).join(' ') || order.guest_name || 'Guest'}<br />
                                <small>{order.email}</small>
                              </td>
                              <td>XCG {parseFloat(order.total).toFixed(2)}</td>
                              <td>{order.payment_method}<br /><small>{order.payment_status}</small></td>
                              <td>{order.status}</td>
                              <td>{new Date(order.created_at).toLocaleDateString()}</td>
                              <td>
                                <button className="btn-small" aria-label={'View order ' + order.order_number} onClick={() => setDetailId(order.id)}>
                                  View
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
              {activeTab !== 'dashboard' && (
                <Pagination data={data} onPage={page => setPages(previous => ({ ...previous, [activeTab]: page }))} />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  )
}

export default Admin
