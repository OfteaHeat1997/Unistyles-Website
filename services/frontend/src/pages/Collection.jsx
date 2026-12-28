import { useStoreContact } from '../hooks/useStoreContact'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigationType, useSearchParams } from 'react-router-dom'
import { useProductsByCategory, useCategory } from '../hooks/useProducts'
import { getCategoryHelpUrl } from '../utils/whatsapp'
import QuickViewModal from '../components/QuickViewModal'
import CatalogDialog from '../components/CatalogDialog'
import CollectionCard, { useCollectionWishlist } from './CollectionCard'
import CollectionFilters, { ActiveFilters, CollectionTabs, filterGroups } from './CollectionFilters'
import CollectionFinder from './CollectionFinder'
import { collectionItem, fieldLabel, hasPrice, priceBands, readFilters, sortedMatches, unavailable, updateParams } from './collectionModel'
import './Collection.css'

const empty = []

export default function Collection({ category, ...props }) {
  const query = useProductsByCategory(category)
  const { data: content } = useCategory(category)
  return <CollectionView category={category} query={query} {...props} title={content?.name || props.title} description={content?.description || props.description} />
}

function Routine({ items }) {
  const steps = new Map()
  for (const { fields, product } of items) {
    if (!fields.step || unavailable(product) || product.inStock !== true || !hasPrice(product)) continue
    if (!steps.has(fields.step)) steps.set(fields.step, [])
    const products = steps.get(fields.step)
    if (products.length < 2) products.push(product)
  }
  if (!steps.size) return null
  return (
    <section className="uc-routine">
      <h2>Shop by routine step</h2>
      <div>
        {[...steps].map(([step, products]) => <section key={step}>
          <h3>{fieldLabel(step)}</h3>
          {products.map(product => <Link key={product.id} to={'/product/' + product.id}>{product.name}</Link>)}
        </section>)}
      </div>
    </section>
  )
}

export function CollectionView({ category, title, tag, description, fields, tabField, allLabel,
  quizTitle, quizFields, metadata, query, low, high, minMax = false, routine = false }) {
  const { data, isLoading, isError, refetch } = query
  const { chat } = useStoreContact()
  const products = data?.products || empty
  const [params, setParams] = useSearchParams()
  const [quickId, setQuickId] = useState(null)
  const [mobile, setMobile] = useState(false)
  const [finder, setFinder] = useState(false)
  const wishlist = useCollectionWishlist()
  const location = useLocation()
  const navigationType = useNavigationType()
  const listing = useRef(null)
  const restored = useRef(false)
  const items = useMemo(() => products.map(product => collectionItem(product, category)), [products, category])
  const ranges = priceBands(low, high)
  const filters = readFilters(params, fields)
  const invalidRange = !!(filters.min && filters.max && Number(filters.min) > Number(filters.max))
  const sort = ['price-low', 'price-high', 'name'].includes(params.get('sort')) ? params.get('sort') : ''
  const pageSize = Number(params.get('show'))
  const visible = Number.isSafeInteger(pageSize) && pageSize > 12 && pageSize % 12 === 0 ? pageSize : 12
  const groups = filterGroups(items, fields, filters, ranges)
  const results = sortedMatches(items, filters, ranges, sort)
  const current = products.find(product => product.id === quickId)
  const storageKey = 'collection-scroll:' + location.key

  // Store the position only for actual product navigation. Direct links and
  // new filter selections never inherit an older visit's scroll position.
  function rememberPosition(event) {
    if (event.ctrlKey || event.metaKey || !event.target.closest('a[href^="/product/"]')) return
    try { sessionStorage.setItem(storageKey, String(window.scrollY)) } catch { /* optional storage */ }
  }

  useEffect(() => {
    if (restored.current || isLoading || navigationType !== 'POP') return
    let position
    try { position = sessionStorage.getItem(storageKey) } catch { return }
    if (position == null) return
    const handle = requestAnimationFrame(() => {
      restored.current = true
      window.scrollTo(0, Number(position))
      try { sessionStorage.removeItem(storageKey) } catch { /* optional storage */ }
    })
    return () => cancelAnimationFrame(handle)
  }, [storageKey, navigationType, isLoading])

  function update(changes, reset = false) {
    if (changes.price) changes = { ...changes, min: '', max: '' }
    setParams(updateParams(params, changes, reset), { replace: true, preventScrollReset: true })
  }

  const clear = () => update({}, true)
  const find = quizTitle && products.length ? () => { setMobile(false); setFinder(true) } : null
  const scrollToListing = () => listing.current?.scrollIntoView({ block: 'start' })
  const prices = category === 'accesorios' ? products.filter(hasPrice).map(product => product.price) : []
  const bounds = prices.length ? [Math.min(...prices), Math.max(...prices)] : null
  const filterProps = { filters, groups, update, clear, tabField, quizTitle, minMax, bounds, invalidRange, category,
    onFind: find, help: category === 'brand' ? null : getCategoryHelpUrl(category, chat), count: results.length }

  return (
    <div className={'us-collection uc-' + category} onClickCapture={rememberPosition}>
      <section className="uc-hero">
        <span className="uc-eyebrow">{tag}</span>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
        {find && <button type="button" onClick={find}>{quizTitle}</button>}
        {category === 'accesorios' && <button type="button" onClick={scrollToListing}>Shop Collection</button>}
      </section>
      {tabField && <CollectionTabs group={groups.find(group => group.field === tabField)}
        filters={filters} update={update} allLabel={allLabel} />}
      <div className="uc-layout" ref={listing}>
        <aside className="uc-desktop"><CollectionFilters {...filterProps} /></aside>
        {mobile && <CatalogDialog title="Filters" className="uc-mobile-panel" onClose={() => setMobile(false)}>
          <CollectionFilters {...filterProps} onDone={() => setMobile(false)} />
        </CatalogDialog>}
        <section className="uc-main" aria-label="Products">
          <div className="uc-toolbar">
            <button type="button" className="uc-mobile-toggle" onClick={() => setMobile(true)}>Filters
              {Object.keys(filters).length > 0 && ' (' + Object.keys(filters).length + ')'}
            </button>
            <span role="status">{!isLoading && !isError && results.length + (results.length === 1 ? ' product' : ' products')}</span>
            <select aria-label="Sort products" value={sort} onChange={event => update({ sort: event.target.value })}>
              <option value="">Catalog order</option>
              <option value="price-low">Price: Low to High</option>
              <option value="price-high">Price: High to Low</option>
              <option value="name">Name: A-Z</option>
            </select>
          </div>
          <ActiveFilters {...filterProps} />
          {wishlist.error && <p role="alert">Could not save your wishlist. Check browser storage.</p>}
          {isLoading ? <p className="uc-message" role="status">Loading products…</p> :
            isError ? <div className="uc-message" role="alert">
              <p>Unable to load these products.</p>
              <button className="uc-primary" onClick={() => refetch()}>Try again</button>
            </div> : !results.length ? <div className="uc-message">
              <h2>{invalidRange ? 'Check your price range' : 'No products found'}</h2>
              {Object.keys(filters).length ? <button className="uc-primary" onClick={clear}>Clear Filters</button> :
                <Link to="/">Return to Home</Link>}
            </div> : <>
              <div className="uc-grid">
                {results.slice(0, visible).map(item =>
                  <CollectionCard key={item.product.id} item={item} metadata={metadata}
                    wishlist={wishlist} onPreview={product => setQuickId(product.id)} />
                )}
              </div>
              {visible < results.length && <button className="uc-more" onClick={() => update({ show: visible + 12 })}>
                Load More ({results.length - visible} remaining)
              </button>}
            </>}
        </section>
      </div>
      {routine && !isError && <Routine items={results} />}
      <QuickViewModal product={current} isOpen={!!current} onClose={() => setQuickId(null)} />
      {finder && <CollectionFinder title={quizTitle} items={items} fields={quizFields} ranges={ranges}
        onClose={() => setFinder(false)} onShop={selected => {
          update(selected, true)
          requestAnimationFrame(scrollToListing)
        }} />}
    </div>
  )
}
