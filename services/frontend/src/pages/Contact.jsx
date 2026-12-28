import PageContent from '../components/PageContent'
import { studio } from '../services/homeContent'
import { usePage } from '../hooks/useProducts'
import { useStoreContact } from '../hooks/useStoreContact'
import { Link } from 'react-router-dom'
import { getGeneralQuestionUrl } from '../utils/whatsapp'
import './StoreInfo.css'

function Contact() {
  const { data: page } = usePage('contact')
  const { phone, chat, email, tagline, location, social, hours } = useStoreContact()
  return (
    <section className="store-info store-contact">
      <h1 {...studio('pages', page?.id, 'title')}>{page?.title || 'Contact Us'}</h1>
      <p {...studio('pages', page?.id, 'excerpt')}>{page?.excerpt || 'Ask about a product, your order or delivery in Curaçao.'}</p>
      <PageContent page={page} />
      <div className="store-contact-grid">
        <div>
          <h2>Get in touch</h2>
          <a href={getGeneralQuestionUrl(chat)} className="btn-whatsapp" target="_blank" rel="noopener noreferrer">
            Chat on WhatsApp
          </a>
          <dl {...studio('business_settings', null, 'phone', 'email', 'address', 'business_hours')}>
            <dt>Phone</dt><dd><a href={'tel:' + phone}>{phone}</a></dd>
            <dt>Email</dt><dd><a href={'mailto:' + encodeURIComponent(email).replace('%40','@')}>{email}</a></dd>
            <dt>Location</dt><dd>{location}</dd>
            <dt>Hours in Curaçao</dt>
            <dd>Monday to Friday · {hours.weekdays}<br />Saturday · {hours.saturday}<br />Sunday · {hours.sunday}</dd>
          </dl>
          <nav aria-label="Social profiles" {...studio('business_settings', null, 'social_links')}>
            <a href={social.instagram} target="_blank" rel="noopener noreferrer">Instagram</a>
            <a href={social.facebook} target="_blank" rel="noopener noreferrer">Facebook</a>
            <a href={social.tiktok} target="_blank" rel="noopener noreferrer">TikTok</a>
          </nav>
        </div>
        <form action={'https://wa.me/' + chat} method="get" target="_blank" rel="noopener noreferrer">
          <h2>Write a WhatsApp message</h2>
          <p id="contact-help">Your message will open in WhatsApp. Review it there and press Send when you’re ready.</p>
          <label htmlFor="contact-text">Message</label>
          <textarea id="contact-text" name="text" required maxLength={700} rows={6}
            aria-describedby="contact-help contact-privacy" placeholder="How can we help?"
            onChange={event => event.target.setCustomValidity(event.target.value.trim() ? '' : 'Please enter a message.')} />
          <p id="contact-privacy">Leave out passwords and payment details. <Link to="/privacy">Privacy policy</Link></p>
          <button type="submit" className="btn-shop">Continue to WhatsApp</button>
        </form>
      </div>
    </section>
  )
}

export default Contact
