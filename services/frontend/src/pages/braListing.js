import { availableBraVariants, braProductLink, filterBraProducts, normalizeBraColor } from '../utils/braFilters.js'
import { coverColor, getBraViews, initialBraVariant } from '../utils/braGallery.js'

// Keep leading zeroes and cup suffixes, including a separated suffix such as 011654 C.
function referenceKey(value) {
  return String(value ?? '').toUpperCase().replace(/^\s*REF(?:ERENCE)?/, '').replace(/[\s.#-]+/g, '')
}

// Only normalized, sellable sizes reach this function. 2XL is a letter size, not cup XL.
const sizeGroup = size => size.match(/^\d{2}([A-Z]+)$/)?.[1] || 'letters'
export const groupLabel = group => group === 'letters' ? 'Letter sizes' : `Cup ${group}`

export function braListing(products, { reference = '', group = '', size = '', color = '' } = {}) {
  const query = referenceKey(reference)
  const wantedColor = normalizeBraColor(color)
  const groups = new Map()
  const candidates = []

  for (const product of products) {
    if (query && !referenceKey(product.ref).includes(query)) continue
    const stock = availableBraVariants(product)
    // Choosing a cup resets the exact size. Count each product once per possible cup.
    const groupsHere = new Set(stock
      .filter(v => !wantedColor || normalizeBraColor(v.color) === wantedColor)
      .map(v => sizeGroup(v.size)))
    for (const key of groupsHere) groups.set(key, (groups.get(key) || 0) + 1)

    const variants = group ? stock.filter(v => sizeGroup(v.size) === group) : stock
    if (!group || variants.length) candidates.push({ product, variants })
  }

  const result = filterBraProducts(candidates, size, color)
  return {
    ...result,
    products: result.products.map(row => row.product),
    groups: [...groups].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
  }
}

export function braCard(product, { group = '', size = '', color = '' } = {}) {
  const stock = availableBraVariants(product)
  const wantedColor = normalizeBraColor(color)
  const variants = stock.filter(v =>
    (!group || sizeGroup(v.size) === group) &&
    (!size || v.size === size) &&
    (!wantedColor || normalizeBraColor(v.color) === wantedColor))
  const choice = initialBraVariant(product, variants, size, color)
  const selectedColor = normalizeBraColor(choice?.color)
  const unknownCover = selectedColor && !coverColor(product) &&
    new Set(stock.map(v => normalizeBraColor(v.color))).size > 1 &&
    !product.galleryViews?.some(photo => normalizeBraColor(photo.color) === selectedColor)
  const preview = unknownCover && (wantedColor || size || group)
    ? undefined
    : getBraViews(product, choice?.color)[0]?.url

  return {
    link: braProductLink(product, choice?.size, choice?.color),
    preview,
    referenceOnly: Boolean(unknownCover && preview),
    sizes: [...new Set(variants.map(v => v.size))],
    quantity: variants.reduce((total, v) => total + Number(v.stockQuantity), 0)
  }
}
