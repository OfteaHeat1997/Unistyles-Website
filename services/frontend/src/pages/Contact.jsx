import { usePage } from '../hooks/useProducts'
import { useStoreContact } from '../hooks/useStoreContact'
import { Link } from 'react-router-dom'
import { BUSINESS } from '../config'
import { getGeneralQuestionUrl } from '../utils/whatsapp'
import './StoreInfo.css'

function Contact() {
  const { data: page } = usePage('contact')
  const { phone, chat, email } = useStoreContact()
  return (
    <section className="store-info store-contact">
      <h1>{page?.title || 'Contact Us'}</h1>
      <p>{page?.excerpt || 'Ask about a product, your order or delivery in Curaçao.'}</p>
      <div className="store-contact-grid">
        <div>
          <h2>Get in touch</h2>
          <a href={getGeneralQuestionUrl(chat)} className="btn-whatsapp" target="_blank" rel="noopener noreferrer">
            Chat on WhatsApp
          </a>
          <dl>
            <dt>Phone</dt><dd><a href={'tel:' + phone}>{phone}</a></dd>
            <dt>Email</dt><dd><a href={'mailto:' + encodeURIComponent(email).replace('%40','@')}>{email}</a></dd>
            <dt>Location</dt><dd>{BUSINESS.location}</dd>
            <dt>Hours in Curaçao</dt>
            <dd>Monday to Friday · {BUSINESS.hours.weekdays}<br />Saturday · {BUSINESS.hours.saturday}<br />Sunday · {BUSINESS.hours.sunday}</dd>
          </dl>
          <nav aria-label="Social profiles">
            <a href={BUSINESS.social.instagram} target="_blank" rel="noopener noreferrer">Instagram</a>
            <a href={BUSINESS.social.facebook} target="_blank" rel="noopener noreferrer">Facebook</a>
            <a href={BUSINESS.social.tiktok} target="_blank" rel="noopener noreferrer">TikTok</a>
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
