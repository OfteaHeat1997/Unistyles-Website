const letterSizes = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', 'XXXL', '3XL', '4XL', '5XL']

export function normalizeBraSize(value) {
  const size = String(value ?? '').toUpperCase().replace(/\s+/g, '')
  // Reject malformed inventory entries such as "368C" and concatenated lists.
  return letterSizes.includes(size) || /^(?:2[8-9]|[34]\d|50)(?:AA|[A-K]|DD|DDD|FF|GG|HH|JJ)$/.test(size)
    ? size : ''
}

const cleanColor = value => String(value ?? '').trim().replace(/\s+/g, ' ')
export const normalizeBraColor = value => cleanColor(value).toLowerCase()

export function availableBraVariants(product) {
  if (product?.inStock === false || !Array.isArray(product?.variants)) return []
  return product.variants.flatMap(variant => {
    const size = normalizeBraSize(variant?.size)
    const quantity = Number(variant?.stockQuantity)
    if (!size || !variant.inStock || !Number.isFinite(quantity) || quantity <= 0) return []
    return [{ ...variant, size, color: cleanColor(variant.color) }]
  })
}

// A color is sold out only if no valid size of that color is still available.
export function soldOutBraColors(product, available = availableBraVariants(product)) {
  const live = new Set(available.map(v => normalizeBraColor(v.color)))
  const sold = new Map()
  for (const variant of Array.isArray(product?.variants) ? product.variants : []) {
    const key = normalizeBraColor(variant?.color)
    if (!key || live.has(key) || !normalizeBraSize(variant.size)) continue
    if (product.inStock === false || variant.inStock === false || Number(variant.stockQuantity) === 0) {
      sold.set(key, cleanColor(variant.color))
    }
  }
  return [...sold.values()]
}

export function compareSizes(a, b) {
  const first = letterSizes.indexOf(a)
  const second = letterSizes.indexOf(b)
  if (first !== -1 || second !== -1) return first - second
  return a.localeCompare(b, 'en', { numeric: true })
}

// Each choice must exist in the same sellable variant as the opposite filter.
// Count products once, even when several SKUs share a size or color.
export function filterBraProducts(products, size = '', color = '') {
  const selectedSize = normalizeBraSize(size)
  const selectedColor = normalizeBraColor(color)
  const sizes = new Map()
  const colors = new Map()
  const matches = products.filter(product => {
    const seenSizes = new Set()
    const seenColors = new Set()
    let matched = !size && !selectedColor
    for (const variant of availableBraVariants(product)) {
      const colorKey = normalizeBraColor(variant.color)
      const sameSize = !size || selectedSize === variant.size
      const sameColor = !selectedColor || selectedColor === colorKey
      if (sameSize && sameColor) matched = true
      if (sameColor && !seenSizes.has(variant.size)) {
        seenSizes.add(variant.size)
        sizes.set(variant.size, (sizes.get(variant.size) || 0) + 1)
      }
      if (sameSize && colorKey && !seenColors.has(colorKey)) {
        seenColors.add(colorKey)
        const option = colors.get(colorKey) || { name: variant.color, count: 0 }
        option.count++
        colors.set(colorKey, option)
      }
    }
    return matched
  })
  return {
    products: matches,
    sizes: [...sizes].sort(([a], [b]) => compareSizes(a, b)),
    colors: [...colors.values()].sort((a, b) => a.name.localeCompare(b.name))
  }
}

export function braProductLink(product, size, color) {
  const params = new URLSearchParams()
  if (size) params.set('size', normalizeBraSize(size))
  if (color) params.set('color', cleanColor(color))
  return '/product/' + product.id + (params.size ? '?' + params : '')
}
