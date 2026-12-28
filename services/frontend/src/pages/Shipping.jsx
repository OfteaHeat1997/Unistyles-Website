import DeliveryMap from '../components/DeliveryMap'
import { Link } from 'react-router-dom'
import PageContent from '../components/PageContent'
import { studio } from '../services/homeContent'
import { usePage } from '../hooks/useProducts'
import { useStoreContact } from '../hooks/useStoreContact'
import { getGeneralQuestionUrl } from '../utils/whatsapp'
import { useDeliveryZones } from '../hooks/useDeliveryZones'

function Shipping() {
  const { data: page } = usePage('shipping')
  const { chat } = useStoreContact()
  const { policy, zones, error, isLoading, refetch, homeDeliveryAvailable, deliveryMinimum } = useDeliveryZones({ verifyOnMount: true })

  return (
    <>
      {/* Breadcrumb */}
      <div style={{ background: 'var(--cream-bg)', padding: '15px 0' }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '0 20px', fontSize: '13px' }}>
          <Link to="/" style={{ color: 'var(--charcoal)', textDecoration: 'none' }}>Home</Link>
          <span style={{ margin: '0 10px', color: 'var(--text-tertiary)' }}>/</span>
          <span style={{ color: 'var(--muted-gold)' }}>{page?.title || 'Shipping & Delivery'}</span>
        </div>
      </div>

      <section style={{ padding: '60px 0' }}>
        <div style={{ maxWidth: '1000px', margin: '0 auto', padding: '0 20px' }}>
          <h1 {...studio('pages', page?.id, 'title')} style={{ fontFamily: "'Playfair Display', serif", fontSize: '32px', marginBottom: '10px', textAlign: 'center' }}>
            {page?.title || 'Shipping & Delivery'}
          </h1>
          <p style={{ textAlign: 'center', color: 'var(--dark-warmth)', marginBottom: '40px', maxWidth: '600px', margin: '0 auto 40px' }}>
            Free pickup by appointment {policy?.address && <>· {policy.address}</>}<br/>
            Wait for confirmation before collecting your order.
            {page?.excerpt && <><br /><span {...studio('pages', page.id, 'excerpt')}>{page.excerpt}</span></>}
          </p>

          {!error && !homeDeliveryAvailable && <p role="status" style={{ textAlign: 'center', marginBottom: 24 }}>
            Home delivery is unavailable online. Choose free pickup at checkout or{' '}
            <a href={getGeneralQuestionUrl(chat)} target="_blank" rel="noopener noreferrer">ask about delivery on WhatsApp ↗</a>.
          </p>}
          {/* Free delivery banner */}
          {deliveryMinimum != null && <div style={{
            background: 'linear-gradient(135deg, #1A1A1A 0%, #2d2d2d 100%)', color: 'var(--white)',
            padding: '30px', borderRadius: '12px', marginBottom: '40px', textAlign: 'center'
          }}>
            <i className="fas fa-truck" style={{ fontSize: '36px', color: 'var(--muted-gold)', marginBottom: '12px' }}></i>
            <h2 style={{ fontSize: '24px', marginBottom: '5px' }}>
              Free delivery in eligible zones from <span style={{ color: 'var(--muted-gold)' }}>XCG {deliveryMinimum}</span>
            </h2>
            <p style={{ color: 'rgba(255,255,255,0.7)' }}>After discounts. Check your zone below and confirm your pin at checkout.</p>
          </div>}

          <PageContent page={page} />
          {homeDeliveryAvailable && !error && zones.length > 0 && <DeliveryMap />}
          {/* Delivery Zones */}
          <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: '24px', marginBottom: '25px' }}>
            <i className="fas fa-map-pin" style={{ color: 'var(--muted-gold)', marginRight: '10px' }}></i>
            Delivery rates for reference
          </h2>
          {!error && zones.length > 0 && <p style={{ marginBottom: 20 }}>
            Neighborhoods are examples. Coverage, price and timing depend on your exact location and an open delivery slot.
          </p>}

          {isLoading ? (
            <p style={{ color: 'var(--dark-warmth)' }}>Loading zones…</p>
          ) : error || !zones.length ? (
            <p role="status">Delivery rates are unavailable. <button type="button" className="btn-outline" onClick={() => refetch()}>Retry</button></p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', marginBottom: '40px' }}>
              {zones.map(zone => (
                <div key={zone.id} style={{
                  border: '1px solid var(--border-light)', borderRadius: '12px', overflow: 'hidden',
                  boxShadow: '0 2px 10px rgba(0,0,0,0.04)'
                }}>
                  <div style={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    padding: '18px 24px', background: 'var(--cream-bg)', borderBottom: '1px solid var(--border-light)'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div style={{
                        width: '14px', height: '14px', borderRadius: '50%', background: zone.color, flexShrink: 0
                      }}></div>
                      <div>
                        <h3 style={{ fontSize: '16px', margin: 0 }}>{zone.name}</h3>
                        <p style={{ fontSize: '12px', color: 'var(--dark-warmth)', margin: 0 }}>
                          <i aria-hidden="true" className="fas fa-clock" style={{ marginRight: '4px' }}></i>
                          {!homeDeliveryAvailable || zone.bookable === false ? 'Reference only · No online slots' : 'Confirm your location and time at checkout'}
                          {homeDeliveryAvailable && zone.bookable === true && zone.freeThreshold != null && (
                            <> • Free from XCG {zone.freeThreshold}</>
                          )}
                        </p>
                      </div>
                    </div>
                    <span style={{
                      background: zone.fee === 0 ? '#e8f5e9' : '#fff3e0',
                      color: zone.color,
                      padding: '6px 16px', borderRadius: '20px',
                      fontSize: '14px', fontWeight: '700'
                    }}>
                      XCG {zone.fee}
                    </span>
                  </div>

                  {zone.neighborhoods.length > 0 && <div style={{ padding: '16px 24px' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '12px' }}>
                      {zone.neighborhoods.map(area => (
                        <div key={area.name} style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                          <i className="fas fa-map-marker-alt" style={{ color: zone.color, marginTop: '3px', fontSize: '12px', flexShrink: 0 }}></i>
                          <div>
                            <span style={{ fontWeight: '600', fontSize: '14px' }}>{area.name}</span>
                            {area.desc && (
                              <p style={{ fontSize: '12px', color: 'var(--dark-warmth)', margin: '2px 0 0' }}>{area.desc}</p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>}
                </div>
              ))}
            </div>
          )}

          {/* Zone Legend */}
          {!error && homeDeliveryAvailable && zones.some(zone => zone.bookable) && <div style={{
            display: 'flex', justifyContent: 'center', gap: '30px', flexWrap: 'wrap',
            padding: '20px', background: 'var(--cream-bg)', borderRadius: '10px', marginBottom: '40px'
          }}>
            {zones.filter(zone => zone.bookable).map(zone => (
              <div key={zone.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}>
                <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: zone.color }}></div>
                <span>{zone.name.split('—')[0].trim()}: <strong>{zone.fee === 0 ? 'FREE' : `XCG ${zone.fee}`}</strong></span>
              </div>
            ))}
          </div>}

          {/* How It Works */}
          <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: '24px', marginBottom: '25px' }}>
            How It Works
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '20px', marginBottom: '40px' }}>
            {[
              { icon: 'fa-shopping-bag', title: '1. Place Order', desc: 'Online or via WhatsApp' },
              { icon: 'fa-check-circle', title: '2. Confirmation', desc: 'Agree on a time with the store' },
              { icon: 'fa-box', title: '3. Preparation', desc: 'We prepare & pack your order' },
              { icon: 'fa-home', title: '4. Receive your order', desc: 'Pick it up or meet the driver if delivery was confirmed' }
            ].map(step => (
              <div key={step.title} style={{
                textAlign: 'center', padding: '25px 15px', background: 'var(--white)',
                borderRadius: '10px', border: '1px solid var(--border-light)'
              }}>
                <div style={{
                  width: '50px', height: '50px', borderRadius: '50%', background: 'var(--cream-bg)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px'
                }}>
                  <i className={`fas ${step.icon}`} style={{ fontSize: '20px', color: 'var(--muted-gold)' }}></i>
                </div>
                <h4 style={{ marginBottom: '5px', fontSize: '14px' }}>{step.title}</h4>
                <p style={{ fontSize: '13px', color: 'var(--dark-warmth)', margin: 0 }}>{step.desc}</p>
              </div>
            ))}
          </div>

          {/* Important Notes */}
          <div style={{
            padding: '25px', background: '#fffef5', border: '1px solid #f0e6c0',
            borderRadius: '10px', marginBottom: '40px'
          }}>
            <h3 style={{ fontSize: '16px', marginBottom: '12px' }}>
              <i className="fas fa-info-circle" style={{ color: 'var(--muted-gold)', marginRight: '8px' }}></i>
              Important Information
            </h3>
            <ul style={{ fontSize: '14px', lineHeight: '2', paddingLeft: '20px', color: 'var(--charcoal)', margin: 0 }}>
              <li>Delivery times are estimates and may vary during holidays or busy periods</li>
              <li>Use your private tracking link to check for updates</li>
              <li>Someone must be available at the delivery address to receive the package</li>
              <li>Delivery requires prepayment. Cash is accepted at pickup.</li>
              <li>Outside confirmed coverage, request a quote via WhatsApp.</li>
            </ul>
          </div>

          {/* CTA */}
          <div style={{ textAlign: 'center', padding: '30px', background: 'var(--cream-bg)', borderRadius: '12px' }}>
            <h3 style={{ marginBottom: '8px' }}>Not sure about your delivery zone?</h3>
            <p style={{ color: 'var(--dark-warmth)', marginBottom: '20px' }}>Ask us about coverage, timing and the delivery fee for your area.</p>
            <a
              href={getGeneralQuestionUrl(chat)}
              className="btn-whatsapp"
              target="_blank"
              rel="noopener noreferrer"
              style={{ display: 'inline-flex' }}
            >
              <i className="fab fa-whatsapp"></i> Ask About Delivery
            </a>
          </div>
        </div>
      </section>
    </>
  )
}

export default Shipping
