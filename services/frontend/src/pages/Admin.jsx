import RouteCalendar, { useCalendar } from '../components/RouteCalendar'
import DispatchCard from '../components/DispatchCard'
import { useState, useEffect } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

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

function Admin({ dispatchOnly = false }) {
  const { user, token, isAuthenticated, isAdmin, loading: authLoading } = useAuth()
  const navigate = useNavigate()
  const [activeTab, setActiveTab] = useState(dispatchOnly ? 'orders' : 'dashboard')
  const [pages, setPages] = useState({ users: 1, orders: 1 })
  const [detailId, setDetailId] = useState(null)
  const [refresh, setRefresh] = useState(0)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [busy, setBusy] = useState(false)
  const canRead = !authLoading && isAuthenticated && isAdmin && !!token
  const calendar = useCalendar(canRead && activeTab === 'orders')
  const path = activeTab === 'dashboard' ? 'admin/stats' : detailId
    ? 'admin/users/' + encodeURIComponent(detailId)
    : 'admin/' + activeTab + '?page=' + pages[activeTab] + '&limit=' + pageSize
  const loading = !error && (result?.path !== path || (activeTab !== 'orders' && result.refresh !== refresh))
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

  useEffect(() => {
    if (!canRead || activeTab !== 'orders') return
    const timer = setInterval(() => setRefresh(previous => previous + 1), 60000)
    return () => clearInterval(timer)
  }, [canRead, activeTab])

  async function updateOrderStatus(id, changes) {
    const order = orders.find(item => item.id === id)
    if (!order || !canRead) throw new Error('Refresh the order before making changes.')
    const path = changes.cancel ? 'orders/' + encodeURIComponent(id) + '/cancel' : 'admin/orders/' + encodeURIComponent(id)
    const body = changes.received
      ? { ...changes, amount: Number(order.total), paymentMethod: order.payment_method }
      : changes
    const data = await adminRequest(path, token, { method: 'PUT', body: JSON.stringify(body) })
    if (!changes.cancel && data.order?.id !== id) {
      setRefresh(count => count + 1)
      throw new Error('The server did not confirm the change. Check the latest order before retrying.')
    }
    const patch = changes.cancel ? { status: 'cancelled', payment_status: 'cancelled' } : data.order
    setResult(current => current?.path === 'admin/orders?page=' + pages.orders + '&limit=' + pageSize
      ? { ...current, data: { ...current.data, orders: current.data.orders.map(o => o.id === id ? { ...o, ...patch } : o) } }
      : current)
    calendar.refetch()
    setRefresh(count => count + 1)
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
      <div className="admin-container" style={dispatchOnly?{display:"block"}:undefined}>
        {/* Sidebar */}
        {!dispatchOnly && <aside className="admin-sidebar">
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
        </aside>}

        {/* Main Content */}
        <main className="admin-main" style={dispatchOnly?{margin:0,maxWidth:1050,width:'100%',marginInline:'auto'}:undefined}>
          <a className="btn-outline" href={dispatchOnly?'/admin':'/admin/delivery'}>{dispatchOnly?'← Administration':'Delivery dashboard →'}</a>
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
              <UserDetail data={data} busy={busy} ownAccount={data.user.id === user.id} onRole={updateRole} />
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
                  <h1>{dispatchOnly?'Delivery dashboard':'Orders'}</h1>
                  <p>On this page · {orders.filter(o=>!['cancelled','delivered'].includes(o.status) && o.dispatch_decision!=='accepted').length} to review · {orders.filter(o=>o.status==='shipped').length} en route or ready · {orders.filter(o=>o.customer_issue).length} reports</p>
                  <RouteCalendar calendar={calendar} refresh={()=>setRefresh(n=>n+1)} />
                  <button onClick={()=>navigate("/admin/delivery")}>Mis entregas ↗</button>
                  <button style={{ marginLeft: 20 }} onClick={() => setRefresh(n => n + 1)}>Refresh orders</button>
                  {!orders.length && <p>No orders yet.</p>}
                  {orders.map(order => <DispatchCard settings={calendar.data} messaging={calendar.data?.messaging} refresh={()=>setRefresh(n=>n+1)} runs={calendar.data?.runs || []} key={order.id} order={order} update={updateOrderStatus} />)}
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
