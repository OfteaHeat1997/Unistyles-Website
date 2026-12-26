import ProductImage from '../components/ProductImage'
import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { cartStore } from '../stores/cartStore'
import { useStoreContact } from '../hooks/useStoreContact'
import { getProductInquiryUrl } from '../utils/whatsapp'

function QuickViewModal({ product, isOpen, onClose }) {
  const { chat } = useStoreContact()
  const [quantity, setQuantity] = useState(1)
  const [selectedSize, setSelectedSize] = useState(product?.size || '')
  const [selectedColor, setSelectedColor] = useState(product?.color || '')

  // Lock body scroll when modal is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden'
    }
    return () => {
      document.body.style.overflow = ''
    }
  }, [isOpen])

  if (!isOpen || !product) return null

  const soldOut = product.inStock === false
  const handleAddToCart = () => {
    if (soldOut) return
    cartStore.addItem(product, quantity, selectedSize, selectedColor)
    onClose()
  }

  const whatsappUrl = getProductInquiryUrl({ name: product.name, ref: product.ref, size: selectedSize, color: selectedColor }, chat)

  // Available sizes based on category
  const sizes = product.size
    ? [product.size]
    : product.categorySlug === 'bras'
      ? ['32B', '34B', '34C', '36B', '36C', '38B', '38C']
      : product.categorySlug === 'panties' || product.categorySlug === 'shapewear'
        ? ['S', 'M', 'L', 'XL']
        : []

  // Available colors - only show defaults for lingerie categories
  const lingerieCategories = ['bras', 'panties', 'shapewear']
  const productCategory = product.categorySlug || (typeof product.category === 'object' ? product.category?.slug : '')
  const colors = product.color
    ? [product.color]
    : lingerieCategories.includes(productCategory)
      ? ['Black', 'Beige', 'White']
      : []

  return createPortal(
    <div className="quickview-overlay" onClick={onClose}>
      <div className="quickview-modal" onClick={(e) => e.stopPropagation()}>
        <button className="quickview-close" onClick={onClose}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="18" y1="6" x2="6" y2="18"/>
            <line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>

        <div className="quickview-content">
          {/* Product Image */}
          <div className="quickview-image">
            <ProductImage product={product} alt={product.name} />
            {product.badge && (
              <span className={`product-badge ${product.badge === 'New' ? 'new' : 'bestseller'}`}>
                {product.badge}
              </span>
            )}
          </div>

          {/* Product Info */}
          <div className="quickview-info">
            {product.brand && (
              <p className="quickview-brand">
                {typeof product.brand === 'object' ? product.brand.name : product.brand}
              </p>
            )}
            <h2 className="quickview-name">{product.name}</h2>
            <p className="quickview-ref">{product.ref}</p>
            <p className="quickview-price">XCG {product.price}</p>

            {/* Size Selection */}
            {sizes.length > 0 && (
              <div className="quickview-option">
                <label>Size</label>
                <div className="quickview-options">
                  {sizes.map((size) => (
                    <button
                      key={size}
                      className={`option-btn ${selectedSize === size ? 'active' : ''}`}
                      onClick={() => setSelectedSize(size)}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Color Selection */}
            {colors.length > 0 && (
              <div className="quickview-option">
                <label>Color</label>
                <div className="quickview-options">
                  {colors.map((color) => (
                    <button
                      key={color}
                      className={`option-btn ${selectedColor === color ? 'active' : ''}`}
                      onClick={() => setSelectedColor(color)}
                    >
                      {color}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Quantity */}
            <div className="quickview-option">
              <label>Quantity</label>
              <div className="quickview-quantity">
                <button disabled={soldOut} onClick={() => setQuantity(Math.max(1, quantity - 1))}>-</button>
                <span>{quantity}</span>
                <button disabled={soldOut} onClick={() => setQuantity(quantity + 1)}>+</button>
              </div>
            </div>

            {/* Actions */}
            <div className="quickview-actions">
              <button className="btn-add-cart" disabled={soldOut} onClick={handleAddToCart}>
                {soldOut ? 'Out of Stock' : 'Add to Cart'}
              </button>
              <a href={whatsappUrl} className="btn-whatsapp" target="_blank" rel="noopener noreferrer">
                <i className="fab fa-whatsapp"></i>
                WhatsApp
              </a>
            </div>

            <Link to={`/product/${product.id}`} className="quickview-details" onClick={onClose}>
              View Full Details
            </Link>
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}

export default QuickViewModal
