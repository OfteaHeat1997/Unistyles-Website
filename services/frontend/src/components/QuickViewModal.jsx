import { useStoreContact } from '../hooks/useStoreContact'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import CatalogDialog from './CatalogDialog'
import ProductImage from './ProductImage'
import useCatalogPurchase from './useCatalogPurchase'
import { getProductInquiryUrl } from '../utils/whatsapp'
import { brandName, priceText } from '../pages/collectionModel.js'

function QuickView({ product, onClose }) {
  const { chat } = useStoreContact()
  const [requested, setRequested] = useState(1)
  const { add, label, busy, error, sold, detailsOnly, remaining } = useCatalogPurchase(product)
  const quantity = Math.min(requested, Math.max(remaining ?? 1, 1))
  const canAdjust = !sold && !detailsOnly && remaining > 0
  const productUrl = '/product/' + product.id
  const whatsapp = getProductInquiryUrl({ name: product.name, ref: product.ref, quantity }, chat)

  return (
    <CatalogDialog title={product.name} className="us-quick-view" onClose={onClose}>
      <div className="quickview-content">
        <div className="quickview-image">
          <ProductImage product={product} alt={product.name} />
        </div>
        <div className="quickview-info">
          {brandName(product) && <p className="quickview-brand">{brandName(product)}</p>}
          <h2 className="quickview-name">{product.name}</h2>
          {product.ref && <p className="quickview-ref">{product.ref}</p>}
          <p className="quickview-price">{priceText(product)}</p>
          {canAdjust && (
            <div className="quickview-option">
              <strong>Quantity</strong>
              <div className="quickview-quantity">
                <button type="button" aria-label="Decrease quantity" disabled={busy || quantity <= 1}
                  onClick={() => setRequested(quantity - 1)}>−</button>
                <span aria-live="polite">{quantity}</span>
                <button type="button" aria-label="Increase quantity" disabled={busy || quantity >= remaining}
                  onClick={() => setRequested(quantity + 1)}>+</button>
              </div>
              <small>{remaining} available to add</small>
            </div>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="quickview-actions">
            {detailsOnly && !sold
              ? <Link className="btn-add-cart" to={productUrl} onClick={onClose}>{label}</Link>
              : <button type="button" className="btn-add-cart" disabled={!canAdjust || busy}
                  onClick={async () => { if (await add(quantity)) onClose() }}>{label}</button>}
            <a href={whatsapp} className="btn-whatsapp" target="_blank" rel="noopener noreferrer">
              <i className="fab fa-whatsapp" aria-hidden="true" /> Ask on WhatsApp
            </a>
          </div>
          {(!detailsOnly || sold) && <Link to={productUrl + (canAdjust && quantity > 1 ? '?quantity=' + quantity : '')}
            className="quickview-details" onClick={onClose}>View Full Details</Link>}
        </div>
      </div>
    </CatalogDialog>
  )
}

// Unmount the selection state on close, even if the category keeps this wrapper mounted.
export default function QuickViewModal({ product, isOpen, onClose }) {
  return isOpen && product ? <QuickView key={product.id} product={product} onClose={onClose} /> : null
}
