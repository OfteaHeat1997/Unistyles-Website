import PageContent, { PagePhoto, usePageSections } from '../components/PageContent'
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
  ['How much is delivery?', <>Pickup is free. See <Link to="/shipping">reference rates by area</Link>. When home delivery is available, checkout calculates the fee using your location and subtotal after discounts.</>],
  ['How long does delivery take?', <>Available times depend on your location and the store’s schedule. Check for open slots at checkout or <Link to="/contact">ask the store</Link>. For pickup by appointment, agree on a time with the store before you travel.</>],
  ['Can I return a product?', <Returns />],
  ['How can I check product details?', <>Check the brand and reference on the product page. <Link to="/contact">Send us the reference</Link> if you need to confirm a colour, label or size.</>],
  ['How do I track my order?', <>Open <Link to="/track-order">Track Your Order</Link> in the browser you used at checkout. If you ordered with an account, sign in with that account. You can also use a private tracking link if you received one. For help, <Link to="/contact">contact us</Link> with your order number.</>],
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
      {cmsQuestions.length > 0 && <PagePhoto src={page?.featuredImage} />}
      {(cmsQuestions.length ? cmsQuestions.map(({ question, answers }) => [question, answers.map((answer, i) => typeof answer === 'string'
        ? <span key={i}>{i > 0 && <br />}{answer}</span>
        : <PagePhoto key={i} src={answer.src} alt={answer.alt} />)]) : questions).map(([question, answer]) => (
        <details key={question} name="store-faq" {...studio('pages', page?.id, 'content')}>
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
