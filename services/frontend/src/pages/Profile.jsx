/**
 * User Profile Page
 *
 * Displays user information, order history, and account settings.
 */

import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

function Profile() {
  const { sessionId } = useAuth()
  return <AccountProfile key={sessionId} />
}

const emptyPassword = { currentPassword: '', newPassword: '', confirmPassword: '' }

function AccountProfile() {
  const navigate = useNavigate()
  const { user, logout, updateProfile, request, endSession } = useAuth()
  const [activeTab, setActiveTab] = useState('profile')
  const [orders, setOrders] = useState([])
  const [ordersError, setOrdersError] = useState('')
  const [ordersLoading, setOrdersLoading] = useState(false)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [retry, setRetry] = useState(0)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formData, setFormData] = useState({ firstName: '', lastName: '', email: '', phone: '' })
  const [passwordData, setPasswordData] = useState(emptyPassword)
  const [message, setMessage] = useState({ type: '', text: '' })

  useEffect(() => {
    if (user && !editing) {
      setFormData({
        firstName: user.firstName || '', lastName: user.lastName || '',
        email: user.email || '', phone: user.phone || ''
      })
    }
  }, [user, editing])

  useEffect(() => {
    if (activeTab !== 'orders') return
    const controller = new AbortController()
    setOrdersLoading(true)
    setOrdersError('')
    request('orders?page=' + page + '&limit=10', { method: 'GET', signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return
      if (!Array.isArray(data.orders)) throw new Error('Order history is unavailable.')
      setOrders(data.orders)
      const { total = data.orders.length, limit = 10 } = data.pagination || {}
      setPages(Math.max(1, Math.ceil(total / limit)))
    }).catch(err => {
      if (!controller.signal.aborted) setOrdersError(err.message)
    }).finally(() => {
      if (!controller.signal.aborted) setOrdersLoading(false)
    })
    return () => controller.abort()
  }, [activeTab, page, retry, request])

  function showTab(tab) {
    if (saving || activeTab === tab) return
    if (tab === 'orders') setOrdersLoading(true)
    setActiveTab(tab)
    setEditing(false)
    setPasswordData(emptyPassword)
    setMessage({ type: '', text: '' })
  }

  function handleLogout() {
    logout()
    navigate('/login', { replace: true })
  }

  async function handleProfileUpdate(e) {
    e.preventDefault()
    if (!editing || saving) return
    const firstName = formData.firstName.trim()
    const lastName = formData.lastName.trim()
    if (!firstName || !lastName) return setMessage({ type: 'error', text: 'Enter your first and last name.' })
    setSaving(true)
    setMessage({ type: '', text: '' })
    const result = await updateProfile({ firstName, lastName, phone: formData.phone.trim() })
    setSaving(false)
    if (result.success) {
      setMessage({ type: 'success', text: 'Profile updated.' })
      setEditing(false)
    } else {
      setMessage({ type: 'error', text: result.error })
    }
  }

  async function handlePasswordChange(e) {
    e.preventDefault()
    if (saving) return
    const { currentPassword, newPassword, confirmPassword } = passwordData
    if (newPassword !== confirmPassword) return setMessage({ type: 'error', text: 'New passwords do not match.' })
    if (newPassword.length < 8 || !/[A-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      return setMessage({ type: 'error', text: 'Use at least eight characters, a capital letter and a number.' })
    }
    setMessage({ type: '', text: '' })
    setSaving(true)
    try {
      const data = await request('users/password', { method: 'PUT', body: { currentPassword, newPassword } })
      if (!data.message) throw new Error('Password change could not be confirmed. Please try again.')
      setPasswordData(emptyPassword)
      if (data.signInRequired) {
        endSession()
        navigate('/login', { replace: true, state: { notice: 'Password changed. Sign in with your new password.' } })
      } else {
        setMessage({ type: 'success', text: 'Password changed.' })
      }
    } catch (error) {
      setMessage({ type: 'error', text: error.message })
    } finally { setSaving(false) }
  }

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    })
  }

  const getStatusColor = (status) => {
    const colors = {
      pending: '#B8862D',
      confirmed: '#3D7A5F',
      processing: '#1B4D4F',
      shipped: '#1F3347',
      delivered: '#3D7A5F',
      cancelled: '#A4443A'
    }
    return colors[status] || '#6B6560'
  }

  return (
    <>
      {/* Breadcrumb */}
      <div style={{ background: 'var(--cream-bg)', padding: '15px 0' }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '0 20px', fontSize: '13px' }}>
          <Link to="/" style={{ color: 'var(--charcoal)', textDecoration: 'none' }}>Home</Link>
          <span style={{ margin: '0 10px', color: 'var(--text-tertiary)' }}>/</span>
          <span style={{ color: 'var(--muted-gold)' }}>My Account</span>
        </div>
      </div>

      <section style={{ padding: '40px 0', background: 'var(--cream-bg)', minHeight: '70vh' }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '0 20px' }}>
          <div className="profile-layout" style={{ display: 'grid', gridTemplateColumns: '280px 1fr', gap: '30px' }}>
            {/* Sidebar */}
            <div>
              <div style={{ background: 'var(--white)', padding: '25px', borderRadius: '10px', marginBottom: '20px' }}>
                <div style={{ textAlign: 'center', marginBottom: '20px' }}>
                  <div style={{
                    width: '80px',
                    height: '80px',
                    borderRadius: '50%',
                    background: 'var(--muted-gold)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    margin: '0 auto 15px',
                    fontSize: '28px',
                    color: 'white',
                    fontWeight: '600'
                  }}>
                    {user?.firstName?.[0]?.toUpperCase() || 'U'}
                  </div>
                  <h3 style={{ fontFamily: "'Playfair Display', serif", marginBottom: '5px' }}>
                    {user?.firstName} {user?.lastName}
                  </h3>
                  <p style={{ fontSize: '13px', color: 'var(--dark-warmth)' }}>{user?.email}</p>
                </div>
              </div>

              <nav style={{ background: 'var(--white)', borderRadius: '10px', overflow: 'hidden' }}>
                <button
                  disabled={saving} onClick={() => showTab('profile')}
                  style={{
                    width: '100%',
                    padding: '15px 20px',
                    border: 'none',
                    background: activeTab === 'profile' ? 'var(--cream-bg)' : 'transparent',
                    borderLeft: activeTab === 'profile' ? '3px solid var(--muted-gold)' : '3px solid transparent',
                    textAlign: 'left',
                    cursor: 'pointer',
                    fontSize: '14px',
                    fontWeight: activeTab === 'profile' ? '600' : '400'
                  }}
                >
                  Profile Information
                </button>
                <button
                  disabled={saving} onClick={() => showTab('orders')}
                  style={{
                    width: '100%',
                    padding: '15px 20px',
                    border: 'none',
                    background: activeTab === 'orders' ? 'var(--cream-bg)' : 'transparent',
                    borderLeft: activeTab === 'orders' ? '3px solid var(--muted-gold)' : '3px solid transparent',
                    textAlign: 'left',
                    cursor: 'pointer',
                    fontSize: '14px',
                    fontWeight: activeTab === 'orders' ? '600' : '400'
                  }}
                >
                  Order History
                </button>
                <button
                  disabled={saving} onClick={() => showTab('security')}
                  style={{
                    width: '100%',
                    padding: '15px 20px',
                    border: 'none',
                    background: activeTab === 'security' ? 'var(--cream-bg)' : 'transparent',
                    borderLeft: activeTab === 'security' ? '3px solid var(--muted-gold)' : '3px solid transparent',
                    textAlign: 'left',
                    cursor: 'pointer',
                    fontSize: '14px',
                    fontWeight: activeTab === 'security' ? '600' : '400'
                  }}
                >
                  Security
                </button>
                <button
                  onClick={handleLogout} disabled={saving}
                  style={{
                    width: '100%',
                    padding: '15px 20px',
                    border: 'none',
                    borderTop: '1px solid var(--border-light)',
                    background: 'transparent',
                    textAlign: 'left',
                    cursor: 'pointer',
                    fontSize: '14px',
                    color: 'var(--error)'
                  }}
                >
                  Logout
                </button>
              </nav>
            </div>

            {/* Main Content */}
            <div>
              {message.text && (
                <div role={message.type === 'success' ? 'status' : 'alert'} style={{
                  padding: '12px 20px',
                  borderRadius: '5px',
                  marginBottom: '20px',
                  background: message.type === 'success' ? 'var(--success-bg)' : 'var(--error-bg)',
                  color: message.type === 'success' ? 'var(--success)' : 'var(--error)'
                }}>
                  {message.text}
                </div>
              )}

              {/* Profile Tab */}
              {activeTab === 'profile' && (
                <div style={{ background: 'var(--white)', padding: '30px', borderRadius: '10px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '25px' }}>
                    <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: '24px' }}>Profile Information</h2>
                    {!editing && (
                      <button
                        onClick={() => setEditing(true)}
                        style={{
                          padding: '8px 16px',
                          border: '1px solid var(--dark)',
                          borderRadius: '5px',
                          background: 'transparent',
                          cursor: 'pointer',
                          fontSize: '13px'
                        }}
                      >
                        Edit Profile
                      </button>
                    )}
                  </div>

                  <form onSubmit={handleProfileUpdate}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(150px, 100%), 1fr))', gap: '20px' }}>
                      <div>
                        <label htmlFor="profile-firstName" style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>First Name</label>
                        <input id="profile-firstName" name="firstName" autoComplete="given-name" required
                          type="text"
                          value={formData.firstName}
                          onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                          disabled={!editing || saving}
                          style={{
                            width: '100%',
                            padding: '12px',
                            border: '1px solid var(--border)',
                            borderRadius: '5px',
                            fontSize: '14px',
                            background: editing ? 'var(--white)' : 'var(--soft-gray)'
                          }}
                        />
                      </div>
                      <div>
                        <label htmlFor="profile-lastName" style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Last Name</label>
                        <input id="profile-lastName" name="lastName" autoComplete="family-name" required
                          type="text"
                          value={formData.lastName}
                          onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                          disabled={!editing || saving}
                          style={{
                            width: '100%',
                            padding: '12px',
                            border: '1px solid var(--border)',
                            borderRadius: '5px',
                            fontSize: '14px',
                            background: editing ? 'var(--white)' : 'var(--soft-gray)'
                          }}
                        />
                      </div>
                    </div>

                    <div style={{ marginTop: '20px' }}>
                      <label htmlFor="profile-email" style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Email</label>
                        <input id="profile-email" name="email" autoComplete="email"
                        type="email"
                        value={formData.email}
                        disabled
                        style={{
                          width: '100%',
                          padding: '12px',
                          border: '1px solid var(--border)',
                          borderRadius: '5px',
                          fontSize: '14px',
                          background: 'var(--soft-gray)',
                          color: 'var(--text-secondary)'
                        }}
                      />
                      <p style={{ fontSize: '12px', color: 'var(--text-tertiary)', marginTop: '5px' }}>Email cannot be changed</p>
                    </div>

                    <div style={{ marginTop: '20px' }}>
                      <label htmlFor="profile-phone" style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Phone (WhatsApp)</label>
                        <input id="profile-phone" name="phone" autoComplete="tel"
                        type="tel"
                        value={formData.phone}
                        onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                        disabled={!editing || saving}
                        style={{
                          width: '100%',
                          padding: '12px',
                          border: '1px solid var(--border)',
                          borderRadius: '5px',
                          fontSize: '14px',
                          background: editing ? 'var(--white)' : 'var(--soft-gray)'
                        }}
                      />
                    </div>

                    {editing && (
                      <div style={{ display: 'flex', gap: '15px', marginTop: '25px' }}>
                        <button
                          type="button" disabled={saving}
                          onClick={() => {
                            setEditing(false)
                            setFormData({
                              firstName: user?.firstName || '',
                              lastName: user?.lastName || '',
                              email: user?.email || '',
                              phone: user?.phone || ''
                            })
                          }}
                          style={{
                            padding: '12px 24px',
                            border: '1px solid var(--border)',
                            borderRadius: '5px',
                            background: 'transparent',
                            cursor: 'pointer',
                            fontSize: '14px'
                          }}
                        >
                          Cancel
                        </button>
                        <button
                          type="submit" disabled={saving}
                          className="btn-shop"
                          style={{ padding: '12px 24px' }}
                        >
                          {saving ? 'Saving…' : 'Save Changes'}
                        </button>
                      </div>
                    )}
                  </form>
                </div>
              )}

              {/* Orders Tab */}
              {activeTab === 'orders' && (
                <div style={{ background: 'var(--white)', padding: '30px', borderRadius: '10px' }}>
                  <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: '24px', marginBottom: '25px' }}>Order History</h2>

                  {ordersLoading ? (
                    <div style={{ textAlign: 'center', padding: '40px' }}>
                      <p role="status">Loading orders…</p>
                    </div>
                  ) : ordersError ? <p role="alert">{ordersError} <button type="button" onClick={() => setRetry(n => n + 1)}>Try again</button></p> : orders.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '40px' }}>
                      <p style={{ color: 'var(--dark-warmth)', marginBottom: '20px' }}>You haven't placed any orders yet.</p>
                      <Link to="/" className="btn-shop">Start Shopping</Link>
                    </div>
                  ) : (
                    <div>
                      {pages > 1 && <nav aria-label="Order history pages" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
                        <button className="btn-small" disabled={page === 1} onClick={() => setPage(n => n - 1)}>Previous</button>
                        <span role="status">Page {page} of {pages}</span>
                        <button className="btn-small" disabled={page >= pages} onClick={() => setPage(n => n + 1)}>Next</button>
                      </nav>}
                      {orders.map((order) => (
                        <div key={order.id} style={{
                          border: '1px solid var(--border-light)',
                          borderRadius: '8px',
                          padding: '20px',
                          marginBottom: '15px'
                        }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
                            <div>
                              <h4 style={{ marginBottom: '5px' }}>Order #{order.orderNumber}</h4>
                              <Link to={'/track-order?order=' + encodeURIComponent(order.orderNumber)}>Track order</Link>
                              <p style={{ fontSize: '13px', color: 'var(--dark-warmth)' }}>
                                {formatDate(order.createdAt)}
                              </p>
                            </div>
                            <span style={{
                              padding: '5px 12px',
                              borderRadius: '15px',
                              fontSize: '12px',
                              fontWeight: '600',
                              color: 'white',
                              background: getStatusColor(order.status),
                              textTransform: 'capitalize'
                            }}>
                              {order.status}
                            </span>
                          </div>

                          <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: '15px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ color: 'var(--dark-warmth)' }}>
                                {order.itemCount ?? order.items?.length ?? 0} item(s)
                              </span>
                              <span style={{ fontWeight: '600' }}>
                                {order.total != null && Number.isFinite(Number(order.total)) ? 'XCG ' + Number(order.total).toFixed(2) : 'Total unavailable'}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Security Tab */}
              {activeTab === 'security' && (
                <div style={{ background: 'var(--white)', padding: '30px', borderRadius: '10px' }}>
                  <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: '24px', marginBottom: '25px' }}>Change Password</h2>

                  <p id="profile-password-guide" style={{ marginBottom: 20 }}>Use at least eight characters, a capital letter and a number. After changing your password, sign in again on each device.</p>
                  <form onSubmit={handlePasswordChange}>
                    <div style={{ marginBottom: '20px' }}>
                      <label htmlFor="profile-currentPassword" style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Current Password</label>
                        <input id="profile-currentPassword" name="currentPassword" autoComplete="current-password" disabled={saving}
                        type="password"
                        value={passwordData.currentPassword}
                        onChange={(e) => setPasswordData({ ...passwordData, currentPassword: e.target.value })}
                        required
                        style={{
                          width: '100%',
                          padding: '12px',
                          border: '1px solid var(--border)',
                          borderRadius: '5px',
                          fontSize: '14px'
                        }}
                      />
                    </div>

                    <div style={{ marginBottom: '20px' }}>
                      <label htmlFor="profile-newPassword" style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>New Password</label>
                        <input id="profile-newPassword" name="newPassword" autoComplete="new-password" disabled={saving}
                        type="password"
                        value={passwordData.newPassword}
                        onChange={(e) => setPasswordData({ ...passwordData, newPassword: e.target.value })}
                        required
                        minLength={8}
                        style={{
                          width: '100%',
                          padding: '12px',
                          border: '1px solid var(--border)',
                          borderRadius: '5px',
                          fontSize: '14px'
                        }}
                        aria-describedby="profile-password-guide"
                      />
                    </div>

                    <div style={{ marginBottom: '25px' }}>
                      <label htmlFor="profile-confirmPassword" style={{ display: 'block', marginBottom: '8px', fontWeight: '500', fontSize: '13px' }}>Confirm New Password</label>
                        <input id="profile-confirmPassword" name="confirmPassword" autoComplete="new-password" disabled={saving}
                        type="password"
                        value={passwordData.confirmPassword}
                        onChange={(e) => setPasswordData({ ...passwordData, confirmPassword: e.target.value })}
                        required
                        style={{
                          width: '100%',
                          padding: '12px',
                          border: '1px solid var(--border)',
                          borderRadius: '5px',
                          fontSize: '14px'
                        }}
                      />
                    </div>

                    <button
                      type="submit" disabled={saving}
                      className="btn-shop"
                      style={{ padding: '12px 24px' }}
                    >
                      {saving ? 'Updating…' : 'Change Password'}
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  )
}

export default Profile
