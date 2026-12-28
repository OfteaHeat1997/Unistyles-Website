import { useStoreContact } from '../hooks/useStoreContact'
import { Link } from 'react-router-dom'
import { BUSINESS } from '../config'
import { getGeneralQuestionUrl } from '../utils/whatsapp'
import './StoreInfo.css'

export function ContactEmail() {
  const { email } = useStoreContact()
  return <a href={'mailto:' + email}>{email}</a>
}

export function Returns() {
  const { chat } = useStoreContact()
  return <>You can return unused items in their original packaging within 7 days of delivery.
    Perfumes and personal care items are excluded for hygiene reasons. To arrange a return, contact us on{' '}
    <a href={getGeneralQuestionUrl(chat)} target="_blank" rel="noopener noreferrer">WhatsApp</a> with your order number.</>
}

export function StorePolicy({ title, children }) {
  return (
    <article className="store-info">
      <Link to="/">Home</Link>
      <h1>{title}</h1>
      <p><em>Last updated in December 2026</em></p>
      {children}
    </article>
  )
}
