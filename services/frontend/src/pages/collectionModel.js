// Catalog values come from Directus. Only literal product terms are recognized
// in a title when a dedicated type field is missing. Unknowns stay unclassified.
export const textKey = value => String(value ?? '').normalize('NFD')
  .replace(/\p{M}/gu, '').replace(/[’']/g, '').trim().toLowerCase().replace(/\s+/g, ' ')

export const brandName = product => String(product.brand?.name ?? (typeof product.brand === 'string' ? product.brand : '')).trim()
export const brandKey = value => textKey(value).replace(/[\s-]/g, '')
export const hasPrice = product => Number.isFinite(product.price) && product.price > 0
export const priceText = product => hasPrice(product) ? 'XCG ' + product.price.toFixed(2) : 'Price pending'
export const unavailable = product => product.inStock === false ||
  (product.stockQuantity != null && Number(product.stockQuantity) <= 0)

export function needsSelection(product) {
  const category = product.category?.slug || product.categorySlug
  return ['bras', 'panties', 'shapewear'].includes(category) ||
    Boolean(product.variants?.length || product.size || product.color)
}

export function remainingUnits(product, cart) {
  if (unavailable(product)) return 0
  if (!Number.isSafeInteger(product.stockQuantity)) return null
  const reserved = cart.reduce((total, item) =>
    String(item.id) === String(product.id) ? total + Number(item.quantity) : total, 0)
  return Math.max(0, Math.min(99, product.stockQuantity) - reserved)
}

const terms = {
  accesorios: [
    [/\b(sets?|conjuntos?|juegos?)\b/, 'Sets'],
    [/\b(earrings?|aretes?|pendientes?)\b/, 'Earrings'],
    [/\b(necklaces?|chokers?|collares?|collar)\b/, 'Necklaces'],
    [/\b(bracelets?|pulseras?)\b/, 'Bracelets'],
    [/\b(rings?|anillos?)\b/, 'Rings']
  ],
  'limpieza-facial': [
    [/\b(micellar|micelar)\b/, 'Micellar water'],
    [/\b(toners?|tonic[oa]?)\b/, 'Toners'],
    [/\b(exfoliants?|exfoliantes?|exfoliators?)\b/, 'Exfoliators'],
    [/\b(serums?|sueros?)\b/, 'Serums'],
    [/\b(cleansers?|limpiador[ae]?s?|desmaquillantes?)\b/, 'Cleansers']
  ],
  desodorantes: [
    [/\b(talcos?|talc)\b/, 'Talc'],
    [/\b(desenredantes?|detanglers?)\b/, 'Detanglers'],
    [/\b(roll[- ]on|deodorants?|desodorantes?)\b/, 'Deodorants']
  ],
  bloqueador: [
    [/\b(spray|aerosol)\b/, 'Spray'],
    [/\b(compact[oa]?)\b/, 'Compact'],
    [/\b(cream|crema)\b/, 'Cream'],
    [/\b(lotion|locion)\b/, 'Lotion']
  ],
  cremas: [
    [/\b(hands?|manos?)\b/, 'Hands'],
    [/\b(body|corporal)\b/, 'Body'],
    [/\b(face|facial|rostro)\b/, 'Face']
  ]
}

function declaredType(category, product) {
  const value = category === 'cremas' ? product.applicationArea :
    category === 'bloqueador' ? product.texture : product.productType
  if (value) return value
  const title = textKey(product.name)
  return terms[category]?.find(([pattern]) => pattern.test(title))?.[1] || ''
}

export function sunFactor(product) {
  // A bare "50+" in a name is not necessarily a protection factor.
  const source = textKey(product.spf)
  const match = source ? source.match(/^(?:(?:spf|fps)\s*)?(\d{1,3}\+?)(?:\s*(?:spf|fps))?$/)
    : textKey(product.name).match(/\b(?:spf|fps)\s*(\d{1,3}\+?)(?!\d)|\b(\d{1,3}\+?)\s*(?:spf|fps)\b/)
  return match ? 'SPF ' + (match[1] || match[2]) : ''
}

const labels = {
  men: 'For Him', women: 'For Her', unisex: 'Unisex', edp: 'Eau de Parfum',
  edt: 'Eau de Toilette', cologne: 'Cologne', splash: 'Body Splash',
  anti_aging: 'Anti-Aging', all: 'All types', hands: 'Hands', face: 'Face', body: 'Body'
}

export function fieldLabel(value) {
  const raw = String(value ?? '').trim()
  return Object.hasOwn(labels, textKey(raw)) ? labels[textKey(raw)] :
    raw.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase())
}

export function collectionItem(product, category) {
  const fields = {
    brand: brandName(product), gender: product.gender, type: declaredType(category, product),
    spf: category === 'bloqueador' ? sunFactor(product) : '',
    family: product.fragranceFamily, concentration: product.concentration,
    intensity: product.intensity, material: product.material, occasion: product.occasion,
    concern: product.skinConcern, skin: product.skinType, step: product.routineStep,
    category: product.category?.name ?? product.categoryName
  }
  const keywords = [product.name, product.ref, product.description, brandName(product),
    product.keyIngredients, ...Object.values(fields), ...(Array.isArray(product.variants) ? product.variants : []).map(v => v?.sku)]
  return { product, fields, keywords: keywords.map(textKey).join(' '),
    reference: textKey(product.ref).replace(/[\s.#-]+/g, '') }
}

// Intervals are disjoint, including prices exactly on a boundary.
export function priceBands(low = 25, high = 40) {
  return [
    { value: 'low', label: 'Under XCG ' + low, matches: price => price < low },
    { value: 'mid', label: 'XCG ' + low + ' – ' + high, matches: price => price >= low && price <= high },
    { value: 'high', label: 'Over XCG ' + high, matches: price => price > high }
  ]
}

export function fieldValue(item, field) {
  return field === 'brand' ? brandKey(item.fields.brand) : textKey(item.fields[field])
}

export function matchesItem(item, filters, ranges, skip) {
  const { product, keywords, reference } = item
  const q = textKey(filters.q)
  if (q && !keywords.includes(q)) {
    const key = q.replace(/[\s.#-]+/g, '')
    if (!key || !reference.includes(key)) return false
  }
  if (filters.stock && (unavailable(product) || !hasPrice(product) || product.inStock !== true)) return false
  if (skip !== 'price' && filters.price) {
    const range = ranges.find(band => band.value === filters.price)
    if (!hasPrice(product) || !range?.matches(product.price)) return false
  }
  if (skip !== 'price' && filters.min && (!hasPrice(product) || product.price < Number(filters.min))) return false
  if (skip !== 'price' && filters.max && (!hasPrice(product) || product.price > Number(filters.max))) return false
  return Object.keys(item.fields).every(field => {
    const selected = filters[field]
    if (skip === field || !selected || !selected.length) return true
    const value = fieldValue(item, field)
    return Array.isArray(selected) ? selected.includes(value) : selected === value
  })
}

export function choices(items, field, filters, ranges) {
  const relevant = items.filter(item => matchesItem(item, filters, ranges, field))
  if (field === 'price') return ranges.map(band => ({
    ...band, count: relevant.filter(({ product }) => hasPrice(product) && band.matches(product.price)).length
  }))
  const options = new Map()
  for (const item of items) {
    const value = fieldValue(item, field)
    if (value && !options.has(value)) options.set(value, {
      value, label: field === 'brand' ? item.fields.brand : fieldLabel(item.fields[field]), count: 0
    })
  }
  for (const item of relevant) {
    const option = options.get(fieldValue(item, field))
    if (option) option.count++
  }
  return [...options.values()].sort((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true }))
}

export function sortedMatches(items, filters, ranges, sort) {
  const result = items.filter(item => matchesItem(item, filters, ranges))
  if (sort === 'name') return result.sort((a, b) => a.product.name.localeCompare(b.product.name))
  if (sort === 'price-low' || sort === 'price-high') return result.sort(({ product: a }, { product: b }) => {
    if (!hasPrice(a) || !hasPrice(b)) return Number(hasPrice(b)) - Number(hasPrice(a))
    return sort === 'price-low' ? a.price - b.price : b.price - a.price
  })
  return result
}

export function readFilters(params, fields) {
  const result = {}
  for (const field of [...fields, 'q', 'min', 'max', 'stock']) {
    const value = params.get(field)
    if (!value) continue
    if (field === 'stock') { if (value === '1') result.stock = '1' }
    else if (field === 'min' || field === 'max') { if (/^\d+(?:\.\d*)?$/.test(value)) result[field] = value }
    else if (field === 'material') result.material = params.getAll('material').map(textKey).filter(Boolean)
    else if (field === 'brand') result.brand = brandKey(value)
    else result[field] = field === 'q' ? value : textKey(value)
  }
  return result
}

export function updateParams(params, changes, reset = false) {
  const next = new URLSearchParams(params)
  if (reset) {
    for (const key of [...next.keys()]) if (key !== 'sort' && !key.startsWith('utm_')) next.delete(key)
  }
  next.delete('show')
  for (const [field, value] of Object.entries(changes)) {
    next.delete(field)
    for (const entry of [].concat(value)) if (entry !== '' && entry != null) next.append(field, entry)
  }
  return next
}
