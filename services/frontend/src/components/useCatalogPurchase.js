import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { cartStore } from '../stores/cartStore'
import { hasPrice, needsSelection, remainingUnits, unavailable } from '../pages/collectionModel.js'

export default function useCatalogPurchase(product) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [added, setAdded] = useState(false)
  const locked = useRef(false)
  const getRemaining = () => remainingUnits(product, cartStore.getCart())
  const remaining = useSyncExternalStore(cartStore.subscribe, getRemaining, getRemaining)
  useEffect(() => {
    if (!added) return
    const timeout = setTimeout(() => setAdded(false), 2200)
    return () => clearTimeout(timeout)
  }, [added])
  const select = needsSelection(product)
  const sold = unavailable(product)
  const detailsOnly = select || !hasPrice(product) || remaining == null || product.inStock !== true
  const label = sold ? 'Out of Stock' : detailsOnly ? (select ? 'View options' : 'View details') :
    busy ? 'Adding…' : remaining === 0 ? 'All in cart' : 'Add to Cart'

  async function add(quantity = 1) {
    if (locked.current || sold || detailsOnly) return false
    const available = remainingUnits(product, cartStore.getCart())
    if (!Number.isSafeInteger(quantity) || quantity <= 0 || available == null || quantity > available) {
      setError('There are not enough units available. Check your cart.')
      return false
    }
    locked.current = true
    setBusy(true)
    setAdded(false)
    setError('')
    try {
      const success = await cartStore.addItem(product, quantity, '', '')
      if (!success) throw new Error('Cart rejected this item')
      setAdded(true)
      return true
    } catch {
      setError(cartStore.getError?.() || 'Could not add this item. Check availability and try again.')
      return false
    } finally {
      locked.current = false
      setBusy(false)
    }
  }

  return { add, error, busy, added, sold, label, detailsOnly, remaining }
}
