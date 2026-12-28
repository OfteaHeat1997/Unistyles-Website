import PageContent, { usePageSections } from '../components/PageContent'
import { studio } from '../services/homeContent'
import { usePage } from '../hooks/useProducts'
import { useStoreContact } from '../hooks/useStoreContact'
import { Link } from 'react-router-dom'
import { getGeneralQuestionUrl } from '../utils/whatsapp'
import { ContactEmail, Returns, StorePolicy } from './StorePolicy'

export default function Terms() {
  const { data: page } = usePage('terms')
  const hasCmsCopy = usePageSections(page).some(block => block.type === 'paragraph')
  const { chat } = useStoreContact()
  return (
    <StorePolicy title={<span {...studio('pages', page?.id, 'title')}>{page?.title || 'Terms & Conditions'}</span>}>
      {hasCmsCopy ? <PageContent page={page} /> : <>
      <h2>1. General</h2>
      <p>These terms govern your use of the UniStyles Curaçao website and purchases made through it. By using our website, you agree to these terms.</p>
      <h2>2. Products & Pricing</h2>
      <p>All prices are in Caribbean guilders (XCG). We reserve the right to correct pricing errors. Product photos are representative and colours may vary slightly. Please check the reference, size and colour before ordering.</p>
      <h2>3. Orders & Payment</h2>
      <p>Review your order total and select an available payment method at checkout. Delivery requires verified payment. Cash is available for pickup. For pickup by appointment, agree on a time with the store and wait for confirmation before collecting your order.</p>
      <h2>4. Delivery</h2>
      <p>See <Link to="/shipping">Shipping & Delivery</Link> for reference rates in Curaçao. Home delivery depends on coverage and available time slots. Checkout uses your location and subtotal after discounts to calculate the fee when delivery is available.</p>
      <h2>5. Returns & Exchanges</h2>
      <p><Returns /></p>
      <h2>6. Privacy</h2>
      <p>We handle your personal information as described in our <Link to="/privacy">Privacy Policy</Link>.</p>
      <h2>7. Contact</h2>
      <p>If you have questions about these terms, email <ContactEmail /> or <a href={getGeneralQuestionUrl(chat)} target="_blank" rel="noopener noreferrer">contact us on WhatsApp</a>.</p>
      </>}
      {!hasCmsCopy && <PageContent page={page} />}
    </StorePolicy>
  )
}
