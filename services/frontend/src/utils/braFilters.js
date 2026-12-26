// Read-only helpers that turn the free-text size/colour of the catalogue into
// clean filter options. Nothing here writes back to the product data.
import { BRA_STYLES, STYLES_BY_REF } from '../data/braStyles.js'

const LETTER_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL']
const CUPS = ['A', 'B', 'C', 'D', 'DD', 'E']

const split = (text) => String(text || '').split(',').map(s => s.trim()).filter(Boolean)
const unique = (list) => [...new Set(list)]

function compareSizes(a, b) {
  const la = LETTER_SIZES.indexOf(a)
  const lb = LETTER_SIZES.indexOf(b)
  if (la !== -1 || lb !== -1) return la - lb
  return parseInt(a) - parseInt(b) || CUPS.indexOf(a.replace(/\d/g, '')) - CUPS.indexOf(b.replace(/\d/g, ''))
}

// "36  B" and "36B" are the same size. Anything that is not a real size (e.g.
// the typo "368C") is dropped instead of guessed.
export function parseSizes(text) {
  return unique(split(text)
    .map(s => s.toUpperCase().replace(/\s+/g, ''))
    .filter(s => LETTER_SIZES.includes(s) || /^(2[8-9]|3[0-9]|4[0-9]|50)(A|B|C|D|DD|E)$/.test(s)))
    .sort(compareSizes)
}

export const isLetterSize = (size) => LETTER_SIZES.includes(size)

// First match wins, so specific names go before general ones.
const COLOURS = [
  [/DARK RED|VINO/, 'Red', 'Dark red', '#7B1E2B'],
  [/ROJO|\bRED\b/, 'Red', 'Red', '#C41E3A'],
  [/ROSADO|ROSA|PINK/, 'Pink', 'Pink', '#EBB4C3'],
  [/CAFE|BROWN/, 'Brown', 'Brown', '#6F4E37'],
  [/HABANO/, 'Brown', 'Tan', '#B08A5E'],
  [/BEIGE|BEIBE|NUDE/, 'Beige', 'Beige', '#E3CDB0'],
  [/NEGRO|BLACK/, 'Black', 'Black', '#1A1A1A'],
  [/BLANCO|WHITE/, 'White', 'White', '#FFFFFF'],
  [/GRIS|GR[AE]Y/, 'Grey', 'Grey', '#9A9A9A'],
  [/[VB]ERDE|GREEN/, 'Green', 'Green', '#5F7F63'],
  [/ORANGE|MANDARIN|NARANJA/, 'Orange', 'Orange', '#E9803A'],
  [/AZUL|BLUE/, 'Blue', 'Blue', '#4A78A8']
]

// → [{ group: 'Beige', name: 'Beige print', hex, print }]
export function parseColours(text) {
  const seen = new Set()
  return split(text).flatMap(raw => {
    const value = raw.toUpperCase()
    const match = COLOURS.find(([re]) => re.test(value))
    if (!match) return []
    const print = /STAMPAD|PRINT/.test(value)
    const name = print ? `${match[2]} print` : match[2]
    if (seen.has(name)) return []
    seen.add(name)
    return [{ group: match[1], name, hex: match[3], print }]
  })
}

export function parseStyles(product) {
  if (product.style) {
    const wanted = split(product.style).map(s => s.toLowerCase().replace(/\s+/g, '-'))
    return BRA_STYLES.map(s => s.id).filter(id => wanted.includes(id))
  }
  // "REF 011970 C" is reference 011970 in cup C
  const base = String(product.ref || '').match(/\d+/)?.[0]
  return STYLES_BY_REF[base] || []
}

export const PRICE_RANGES = [
  { id: 'under-100', label: 'Under XCG 100', test: p => p < 100 },
  { id: '100-120', label: 'XCG 100 – 120', test: p => p >= 100 && p <= 120 },
  { id: 'over-120', label: 'Over XCG 120', test: p => p > 120 }
]

export function toBra(product) {
  const styles = parseStyles(product)
  const brand = typeof product.brand === 'object' ? product.brand?.name : product.brand
  return {
    product,
    sizes: parseSizes(product.size),
    colours: parseColours(product.color),
    styles,
    title: `${brand || 'Leonisa'} Bra`,
    styleText: BRA_STYLES.filter(s => styles.includes(s.id)).map(s => s.label).join(' · '),
    ref: String(product.ref || '').replace(/^REF\s*/i, '')
  }
}

const TESTS = {
  size: (bra, values) => bra.sizes.some(s => values.includes(s)),
  style: (bra, values) => bra.styles.some(s => values.includes(s)),
  colour: (bra, values) => bra.colours.some(c => values.includes(c.group)),
  price: (bra, values) => PRICE_RANGES.some(r => values.includes(r.id) && r.test(Number(bra.product.price)))
}

export const FILTER_KEYS = Object.keys(TESTS)

// OR inside a group, AND between groups
export function filterBras(bras, filters, skip) {
  return bras.filter(bra => FILTER_KEYS.every(key =>
    key === skip || !filters[key]?.length || TESTS[key](bra, filters[key])))
}

// How many bras an option would show given the filters of the other groups
export function countOption(bras, filters, key, value) {
  return filterBras(bras, filters, key).filter(bra => TESTS[key](bra, [value])).length
}

export function availableSizes(bras) {
  const all = unique(bras.flatMap(b => b.sizes)).sort(compareSizes)
  return { band: all.filter(s => !isLetterSize(s)), letter: all.filter(isLetterSize) }
}

export function availableColours(bras) {
  const present = new Set(bras.flatMap(b => b.colours.map(c => c.group)))
  return COLOURS
    .filter(([, group, name]) => group === name && present.has(group))
    .map(([, group, , hex]) => ({ group, hex }))
}

export function sortBras(bras, sort) {
  const price = b => Number(b.product.price)
  if (sort === 'price-low') return [...bras].sort((a, b) => price(a) - price(b))
  if (sort === 'price-high') return [...bras].sort((a, b) => price(b) - price(a))
  return bras
}
