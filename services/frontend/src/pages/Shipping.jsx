import { Link } from 'react-router-dom'
import { BUSINESS } from '../config'
import { useDeliveryZones } from '../hooks/useDeliveryZones'
import DeliveryMap from '../components/DeliveryMap'

function Shipping() {
  const { zones, freeShippingThreshold, isLoading, error, refetch } = useDeliveryZones()
  const availableZones = isLoading || error ? [] : (zones || []).map(zone => {
    const freeThreshold = zone.freeThreshold ?? freeShippingThreshold ?? null
    return { ...zone, freeThreshold, fee: freeThreshold === 0 ? 0 : zone.fee, neighborhoods: zone.neighborhoods || [] }
  })

  return (
    <>
      {/* Breadcrumb */}
      <div style={{ background: 'var(--cream-bg)', padding: '15px 0' }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '0 20px', fontSize: '13px' }}>
          <Link to="/" style={{ color: 'var(--charcoal)', textDecoration: 'none' }}>Home</Link>
          <span style={{ margin: '0 10px', color: 'var(--text-tertiary)' }}>/</span>
          <span style={{ color: 'var(--muted-gold)' }}>Shipping & Delivery</span>
        </div>
      </div>

      <section style={{ padding: '60px 0' }}>
        <div style={{ maxWidth: '1000px', margin: '0 auto', padding: '0 20px' }}>
          <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: '32px', marginBottom: '10px', textAlign: 'center' }}>
            Shipping & Delivery
          </h1>
          <p style={{ textAlign: 'center', color: 'var(--dark-warmth)', maxWidth: '600px', margin: '0 auto 40px' }}>
            Find your neighbourhood below to check delivery times, fees and any free delivery minimum. Confirm your address and total at checkout.
          </p>

          {isLoading ? (
            <p role="status">Loading delivery zones…</p>
          ) : !availableZones.length ? (
            <p role="alert" style={{ marginBottom: 24 }}>
              We can’t confirm delivery rates right now.{' '}
              <button type="button" onClick={() => refetch()} style={{ padding: 10, cursor: 'pointer' }}>
                Try again
              </button>{' '}
              or <Link to="/contact" style={{ textDecoration: 'underline' }}>contact us about your area</Link>.
            </p>
          ) : (
            <>
              {/* Interactive delivery map with zone polygons + geolocation */}
              <div style={{ marginBottom: '40px' }}>
                <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: '24px', marginBottom: '20px' }}>
                  <i className="fas fa-map-marked-alt" style={{ color: 'var(--muted-gold)', marginRight: '10px' }}></i>
                  Delivery Coverage Map
                </h2>
                <DeliveryMap height={420} zones={availableZones} />
              </div>

              {/* Delivery Zones */}
              <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: '24px', marginBottom: '25px' }}>
                <i className="fas fa-map-pin" style={{ color: 'var(--muted-gold)', marginRight: '10px' }}></i>
                Delivery Zones
              </h2>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', marginBottom: '40px' }}>
                {availableZones.map(zone => (
                  <div key={zone.id} style={{
                    border: '1px solid var(--border-light)', borderRadius: '12px', overflow: 'hidden',
                    boxShadow: '0 2px 10px rgba(0,0,0,0.04)'
                  }}>
                    <div style={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px',
                      padding: '18px 24px', background: 'var(--cream-bg)', borderBottom: '1px solid var(--border-light)'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <div style={{
                          width: '14px', height: '14px', borderRadius: '50%', background: zone.color, flexShrink: 0
                        }}></div>
                        <div>
                          <h3 style={{ fontSize: '16px', margin: 0 }}>{zone.name}</h3>
                          <p style={{ fontSize: '12px', color: 'var(--dark-warmth)', margin: 0 }}>
                            <i className="fas fa-clock" style={{ marginRight: '4px' }}></i>{zone.estimatedDays}
                            {zone.freeThreshold != null && Number(zone.fee) > 0 && (
                              <> • Free from XCG {zone.freeThreshold}</>
                            )}
                          </p>
                        </div>
                      </div>
                      <span style={{
                        background: Number(zone.fee) === 0 ? '#e8f5e9' : '#fff3e0',
                        color: 'var(--charcoal)',
                        padding: '6px 16px', borderRadius: '20px',
                        fontSize: '14px', fontWeight: '700'
                      }}>
                        {Number(zone.fee) === 0 ? 'FREE' : `XCG ${zone.fee}`}
                      </span>
                    </div>

                    <div style={{ padding: '16px 24px' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 220px), 1fr))', gap: '12px' }}>
                        {zone.neighborhoods.length === 0 && <p>Ask us to confirm your area.</p>}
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
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* How It Works */}
          <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: '24px', marginBottom: '25px' }}>
            How It Works
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '20px', marginBottom: '40px' }}>
            {[
              { icon: 'fa-shopping-bag', title: '1. Place Order', desc: 'Online or via WhatsApp' },
              { icon: 'fa-check-circle', title: '2. Confirmation', desc: 'Check the address and delivery fee' },
              { icon: 'fa-box', title: '3. Preparation', desc: 'We prepare & pack your order' },
              { icon: 'fa-home', title: '4. Delivery', desc: 'Receive your order at the agreed address' }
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
              <li>Use <Link to="/track-order" style={{ textDecoration: 'underline' }}>Track Your Order</Link> to check its status</li>
              <li>Someone must be available at the delivery address to receive the package</li>
              <li>For Cash on Delivery orders, please have the exact amount ready</li>
              <li>If your neighbourhood is missing, check with us before ordering</li>
            </ul>
          </div>

          {/* CTA */}
          <div style={{ textAlign: 'center', padding: '30px', background: 'var(--cream-bg)', borderRadius: '12px' }}>
            <h3 style={{ marginBottom: '8px' }}>Not sure about your delivery zone?</h3>
            <p style={{ color: 'var(--dark-warmth)', marginBottom: '20px' }}>Tell us your neighbourhood on WhatsApp so we can check the delivery options.</p>
            <a
              href={'https://wa.me/' + BUSINESS.whatsapp + '?text=' + encodeURIComponent('Bon dia! Can you confirm the delivery fee for my neighbourhood?')}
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
