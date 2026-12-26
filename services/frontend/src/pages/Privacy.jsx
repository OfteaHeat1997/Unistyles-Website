import { ContactEmail, StorePolicy } from './StorePolicy'

export default function Privacy() {
  return (
    <StorePolicy title="Privacy Policy">
      <h2>Information we collect</h2>
      <p>When you create an account or place an order, we collect the details you provide, such as your name, email address, phone number and delivery address. We use this information to manage your account, process purchases and respond to questions.</p>
      <h2>Delivery map and location</h2>
      <p>The delivery map loads tiles from OpenStreetMap. This sends your IP address and the requested map area to that service. If you choose “Detect my zone” and grant location access, your browser uses your position to estimate your zone. You can check the list of areas without sharing your location.</p>
      <h2>Messages and external services</h2>
      <p>We use your contact details for order and delivery communications. Opening a WhatsApp draft shares its text with WhatsApp before you send it to us. WhatsApp and linked social platforms have their own privacy policies.</p>
      <h2>Payments</h2>
      <p>If you choose an online payment service, the provider processes the payment information you enter there. Please keep card details and banking credentials out of messages to the store.</p>
      <h2>Browser storage</h2>
      <p>The store uses browser storage to remember shopping information such as your cart. Clearing site data can remove saved items and sign you out.</p>
      <h2>Access, corrections and deletion</h2>
      <p>To request access to your personal information, correct it, ask for deletion or raise a privacy question, email <ContactEmail />.</p>
    </StorePolicy>
  )
}
