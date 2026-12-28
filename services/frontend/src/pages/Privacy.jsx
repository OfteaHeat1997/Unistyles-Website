import PageContent, { usePageSections } from '../components/PageContent'
import { studio } from '../services/homeContent'
import { usePage } from '../hooks/useProducts'
import { ContactEmail, StorePolicy } from './StorePolicy'

export default function Privacy() {
  const { data: page } = usePage('privacy')
  const hasCmsCopy = usePageSections(page).some(block => block.type === 'paragraph')
  return (
    <StorePolicy title={<span {...studio('pages', page?.id, 'title')}>{page?.title || 'Privacy Policy'}</span>}>
      {hasCmsCopy ? <PageContent page={page} /> : <>
      <h2>Information we collect</h2>
      <p>When you create an account or place an order, we collect the details you provide, such as your name, email address, phone number, delivery pin, address and recipient details. We use this information to manage your account, process purchases and respond to questions.</p>
      <h2>Delivery map and location</h2>
      <p>Map services may receive your IP address and the area you view. You can place a delivery pin manually or grant location access. An optional address search sends the search text to OpenStreetMap. We use your delivery location to check coverage and coordinate your order. When live tracking is active, your private tracking link can display delivery progress. Keep that link and any delivery code private.</p>
      <h2>Messages and external services</h2>
      <p>We use your contact details for order and delivery communications. Opening a WhatsApp draft shares its text with WhatsApp before you send it to us. WhatsApp and linked social platforms have their own privacy policies.</p>
      <h2>Payments</h2>
      <p>If you choose an online payment service, the provider processes the payment information you enter there. Please keep card details and banking credentials out of messages to the store.</p>
      <h2>Browser storage</h2>
      <p>The store uses browser storage to remember shopping information such as your cart. When you sign in, you can choose to keep the session on this device or only in this tab. Sign out on shared devices. Clearing site data can remove saved items and sign you out.</p>
      <h2>Access, corrections and deletion</h2>
      <p>To request access to your personal information, correct it, ask for deletion or raise a privacy question, email <ContactEmail />.</p>
      </>}
      {!hasCmsCopy && <PageContent page={page} />}
    </StorePolicy>
  )
}
