import { useState } from 'react'
import { Link } from 'react-router-dom'
import CatalogDialog from '../components/CatalogDialog'
import ProductImage from '../components/ProductImage'
import { brandName, choices, matchesItem, priceText } from './collectionModel'

const questions = {
  gender: 'Who are you shopping for?',
  brand: 'Which brand do you prefer?',
  type: 'What type of product are you looking for?',
  skin: 'Which skin type should it be for?',
  concern: 'Which concern are you looking for?',
  family: 'Which fragrance family do you prefer?',
  intensity: 'Which intensity do you prefer?',
  concentration: 'Which concentration do you prefer?',
  occasion: 'Which occasion is it for?',
  spf: 'Which SPF are you looking for?',
  price: 'What is your budget?'
}

// Each answer narrows the available catalog. The results and the listing use
// exactly the same predicates, with no external recommendations or scores.
export default function CollectionFinder({ title, items, fields, ranges, onClose, onShop }) {
  const [history, setHistory] = useState([])
  const filters = { stock: '1', ...Object.fromEntries(history.filter(([, value]) => value)) }
  const matches = items.filter(item => matchesItem(item, filters, ranges))
  const answered = history.map(([field]) => field)
  const next = fields.filter(field => !answered.includes(field)).map(field => ({
    field, options: choices(matches, field, {}, ranges).filter(option => option.count)
  })).find(group => group.options.length > 1)
  const answer = value => setHistory([...history, [next.field, value]])
  const goBack = () => setHistory(history.slice(0, -1))
  const shop = selected => { onClose(); onShop(selected) }

  return (
    <CatalogDialog title={title} onClose={onClose} className="uc-finder">
      <div className="uc-finder-inner">
        <p className="uc-eyebrow">{title}</p>
        <div aria-live="polite">
          <h2>{next ? questions[next.field] : matches.length ? 'Your matches' : 'No available matches'}</h2>
          <p>{matches.length} {matches.length === 1 ? 'product' : 'products'} in stock</p>
        </div>
        {next ? (
          <div className="uc-finder-options" key={next.field}>
            {next.options.map(option => (
              <button type="button" key={option.value} onClick={() => answer(option.value)}>
                {option.label} <span>({option.count})</span>
              </button>
            ))}
            <button type="button" onClick={() => answer('')}>No preference</button>
          </div>
        ) : (
          <>
            {matches.length > 6 && <p>Showing the first 6 of {matches.length} matches.</p>}
            <div className="uc-finder-results">
              {matches.slice(0, 6).map(({ product }) => (
                <Link to={'/product/' + product.id} key={product.id} onClick={onClose}>
                  <ProductImage product={product} alt={product.name} />
                  <small>{brandName(product)}</small>
                  <strong>{product.name}</strong>
                  <span>{priceText(product)}</span>
                </Link>
              ))}
            </div>
            {!!matches.length && <button className="uc-primary" onClick={() => shop(filters)}>Shop These Results</button>}
          </>
        )}
        <div className="uc-finder-links">
          {history.length > 0 && <button onClick={goBack}>Back</button>}
          {!next && history.length > 0 && <button onClick={() => setHistory([])}>Retake Quiz</button>}
          <button onClick={() => shop({})}>Browse All Products</button>
        </div>
      </div>
    </CatalogDialog>
  )
}
