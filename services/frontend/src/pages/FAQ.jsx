import PageContent, { usePageSections } from '../components/PageContent'
import { faqEntries } from '../services/faqContent'
import { studio } from '../services/homeContent'
import { usePage } from '../hooks/useProducts'
import { useStoreContact } from '../hooks/useStoreContact'
import { Link } from 'react-router-dom'
import { getGeneralQuestionUrl } from '../utils/whatsapp'
import { Returns } from './StorePolicy'

const questions = [
  ['How do I place an order?', <>Choose an item and any available size or colour, add it to your cart and go to checkout. You can also <Link to="/contact">ask for help</Link> before ordering.</>],
  ['Which payment methods can I use?', <>Pay in advance for delivery or choose cash at pickup. Checkout shows the payment options currently available. If you have a question about a payment, <Link to="/contact">contact us</Link> before paying.</>],
  ['How much is delivery?', <>Pickup is free. Delivery depends on your area and the subtotal after discounts. <Link to="/shipping">Check your delivery zone</Link> and review the total at checkout.</>],
  ['How long does delivery take?', <>Check the estimated time for your area on our <Link to="/shipping">delivery page</Link>. Holidays and busy periods can affect delivery times.</>],
  ['Can I return a product?', <Returns />],
  ['How can I check product details?', <>Check the brand and reference on the product page. <Link to="/contact">Send us the reference</Link> if you need to confirm a colour, label or size.</>],
  ['How do I track my order?', <>Open your private tracking link in the browser you used at checkout, or choose <Link to="/track-order">Track Your Order</Link>. If you need help, <Link to="/contact">contact us</Link> with your order number.</>],
  ['Do you have a physical store?', <>UniStyles is an online store based in Curaçao. See <Link to="/shipping">delivery options</Link> for your area.</>],
  ['How do I choose my bra size?', <>Compare the size on your bra label with the sizes offered for your chosen colour. Some styles use letter sizes such as XL. For help, <Link to="/contact">send us the reference and your usual size</Link>.</>],
  ['Can I cancel an order?', <><Link to="/contact">Contact us</Link> as soon as possible with your order number so we can check whether it has shipped and confirm your options.</>]
]

export default function FAQ() {
  const { data: page } = usePage('faq')
  const cmsQuestions = faqEntries(usePageSections(page))
  const { chat } = useStoreContact()
  return (
    <section className="store-info store-faq">
      <Link to="/">Home</Link>
      <h1 {...studio('pages', page?.id, 'title')}>{page?.title || 'Frequently Asked Questions'}</h1>
      {(cmsQuestions.length ? cmsQuestions.map(({ question, answers }) => [question, answers.map((answer, i) => <span key={i}>{i > 0 && <br />}{answer}</span>)]) : questions).map(([question, answer]) => (
        <details key={question} name="store-faq">
          <summary>{question}</summary>
          <p>{answer}</p>
        </details>
      ))}
      {!cmsQuestions.length && <PageContent page={page} />}
      <aside>
        <h2 {...studio('pages', page?.id, 'excerpt')}>{page?.excerpt || 'Still have questions?'}</h2>
        <a href={getGeneralQuestionUrl(chat)} className="btn-whatsapp" target="_blank" rel="noopener noreferrer">
          Chat on WhatsApp
        </a>
      </aside>
    </section>
  )
}
