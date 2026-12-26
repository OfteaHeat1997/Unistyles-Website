import { Link } from 'react-router-dom'
import './StoreInfo.css'

export default function NotFound() {
  return (
    <section className="store-info store-missing">
      <span className="error-number">404</span>
      <h1>Page Not Found</h1>
      <p>The page may have moved or the link may be incorrect.</p>
      <nav aria-label="Find a page">
        <Link to="/" className="btn-shop">Back to Home</Link>
        <Link to="/search">Search products</Link>
        <Link to="/contact">Ask for help</Link>
      </nav>
    </section>
  )
}
