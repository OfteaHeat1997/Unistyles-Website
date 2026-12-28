import { studio } from '../services/homeContent'
import { useStoreContact } from '../hooks/useStoreContact'
import { Link } from 'react-router-dom'
import AnimatedLogo from './AnimatedLogo'
import { useCategories } from '../hooks/useProducts'
import { storeCategories } from './storeNavigation'
import { getGeneralInquiryUrl } from '../utils/whatsapp'

function Footer() {
  const { storeName, phone, chat, email, tagline, location, social, hours } = useStoreContact()
  const { data } = useCategories()
  const categories = storeCategories(data)
  return (
    <footer className="footer">
      <div className="footer-content">
        <div className="footer-brand">
          <Link to="/" aria-label="UniStyles home" className="logo logo-small">
            <AnimatedLogo variant="footer" />
          </Link>
          <p {...studio('business_settings', null, 'tagline', 'logo')}>{tagline}</p>
          <div className="footer-social" {...studio('business_settings', null, 'social_links')}>
            <a href={social.facebook} target="_blank" rel="noopener noreferrer" aria-label="Facebook"><i className="fab fa-facebook-f"></i></a>
            <a href={social.instagram} target="_blank" rel="noopener noreferrer" aria-label="Instagram"><i className="fab fa-instagram"></i></a>
            <a href={getGeneralInquiryUrl(chat)} target="_blank" rel="noopener noreferrer" aria-label="WhatsApp"><i className="fab fa-whatsapp"></i></a>
            <a href={social.tiktok} target="_blank" rel="noopener noreferrer" aria-label="TikTok"><i className="fab fa-tiktok"></i></a>
          </div>
        </div>
        <div className="footer-links">
          {['Lingerie', 'Beauty', 'Accessories'].map(group => {
            const items = categories.filter(c => c.group === group)
            if (!items.length) return null
            return <div key={group} style={{ marginBottom: 20 }}>
              <h4>{group}</h4>
              <ul>{items.map(c => <li key={c.slug}><Link to={c.link}>{c.name}</Link></li>)}</ul>
            </div>
          })}
        </div>
        <div className="footer-links">
          <h4>Help</h4>
          <ul>
            <li><Link to="/shipping">Shipping & Delivery</Link></li>
            <li><Link to="/track-order">Track Your Order</Link></li>
            <li><Link to="/wishlist">Wishlist</Link></li>
            <li><Link to="/faq">FAQ</Link></li>
            <li><Link to="/about">About Us</Link></li>
            <li><Link to="/contact">Contact Us</Link></li>
          </ul>
          <h4 style={{marginTop: '20px'}}>Legal</h4>
          <ul>
            <li><Link to="/terms">Terms & Conditions</Link></li>
            <li><Link to="/privacy">Privacy Policy</Link></li>
          </ul>
        </div>
        <div className="footer-links">
          <h4>Contact</h4>
          <ul {...studio('business_settings', null, 'address', 'email', 'phone')}>
            <li>{location}</li>
            <li><a href={`tel:${phone}`}>{phone}</a></li>
            <li><a href={`mailto:${encodeURIComponent(email).replace('%40','@')}`}>{email}</a></li>
          </ul>
          <h4 style={{marginTop: '20px'}}>Hours</h4>
          <ul {...studio('business_settings', null, 'business_hours')}>
            <li>Mon-Fri: {hours.weekdays}</li>
            <li>Sat: {hours.saturday}</li>
            <li>Sun: {hours.sunday}</li>
          </ul>
        </div>
      </div>
      <div className="footer-bottom">
        <p>&copy; {new Date().getFullYear()} {storeName}. All rights reserved.</p>
        <Link to="/terms" style={{ color: 'inherit', textDecoration: 'underline' }}>Payment &amp; return terms</Link>
      </div>
    </footer>
  )
}

export default Footer
