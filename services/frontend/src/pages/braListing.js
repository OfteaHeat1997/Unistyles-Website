import { availableBraVariants, braProductLink, filterBraProducts, normalizeBraColor, normalizeBraSize } from '../utils/braFilters.js'
import { coverColor, getBraViews, initialBraVariant } from '../utils/braGallery.js'

// Keep leading zeroes and cup suffixes, including a separated suffix such as 011654 C.
function referenceKey(value) {
  return String(value ?? '').toUpperCase().replace(/^\s*REF(?:ERENCE)?/, '').replace(/[\s.#-]+/g, '')
}

// Only normalized, sellable sizes reach this function. 2XL is a letter size, not cup XL.
const sizeGroup = size => size.match(/^\d{2}([A-Z]+)$/)?.[1] || 'letters'
export const groupLabel = group => group === 'letters' ? 'Letter sizes' : `Cup ${group}`

// Keep the listing reproducible on refresh, shared links and browser Back.
const filterKeys = ['reference', 'group', 'size', 'color', 'min', 'max', 'brand', 'style', 'sort', 'show']

export function readBraFilters(params) {
  const filters = {}
  for (const key of filterKeys) {
    const value = params.get(key)
    if (!value) continue
    switch (key) {
      case 'brand':
      case 'style': filters[key] = params.getAll(key).filter(Boolean); break
      case 'size': filters.size = normalizeBraSize(value) || value; break
      case 'group': filters.group = value.toLowerCase() === 'letters' ? 'letters' : value.toUpperCase(); break
      case 'color': filters.color = value.trim().replace(/\s+/g, ' '); break
      case 'min':
      case 'max':
        if (/^\d+(?:\.\d+)?$/.test(value)) filters[key] = value
        break
      case 'sort':
        if (['price-low', 'price-high', 'newest'].includes(value)) filters.sort = value
        break
      case 'show':
        if (Number.isSafeInteger(+value) && +value > 9 && +value % 9 === 0) filters.show = +value
        break
      default: filters[key] = value
    }
  }
  return filters
}

export function writeBraFilters(params, filters) {
  const next = new URLSearchParams(params)
  for (const key of filterKeys) {
    next.delete(key)
    const value = filters[key]
    if (!value || (key === 'show' && value === 9) || (key === 'sort' && value === 'bestselling')) continue
    for (const item of [].concat(value)) next.append(key, item)
  }
  return next
}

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
    color: choice?.color,
    colorCount: new Set(variants.map(v => normalizeBraColor(v.color)).filter(Boolean)).size,
    preview,
    referenceOnly: Boolean(unknownCover && preview),
    sizes: [...new Set(variants.map(v => v.size))],
    quantity: variants.reduce((total, v) => total + Number(v.stockQuantity), 0)
  }
}
