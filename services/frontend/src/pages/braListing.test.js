import test from 'node:test'
import assert from 'node:assert/strict'
import { braCard, braListing, readBraFilters, writeBraFilters } from './braListing.js'

const sku = (size, color, stockQuantity = 1) => ({ size, color, stockQuantity, inStock: stockQuantity > 0 })
const base = {
  id: 2, ref: 'REF 011654', category: { slug: 'bras' }, image: '/assets/beige',
  galleryViews: [
    { color: 'BEIGE', view: 'back', url: '/assets/beige-back' },
    { color: 'NEGRO', view: 'front', url: '/assets/negro' }
  ],
  variants: [sku('36 B', 'BEIGE'), sku('38B', 'BEIGE', 2), sku('38C', 'NEGRO'), sku('40D', 'NEGRO', 0)]
}
const print = { ...base, id: 3, ref: 'REF 011654 C', variants: [sku('38 C', 'BEIGE ESTAMPADO')] }
const black = { ...base, id: 4, ref: 'REF 011654C', variants: [sku('38C', 'NEGRO')] }
const letters = { ...base, id: 27, ref: 'REF 091174', variants: [sku(' XL ', 'NEGRO'), sku('2XL', 'NEGRO')] }
const sold = { ...base, id: 9, ref: 'REF 011968', inStock: false }
const catalog = [base, print, black, letters, sold]

test('refresh and Back restore the right 011654 C and keep its color visible without a photo', () => {
  const search = new URLSearchParams('size=38+c&color=BEIGE++ESTAMPADO&reference=011654+C&group=c')
  const filters = readBraFilters(search)
  assert.deepEqual(filters, { reference: '011654 C', size: '38C', color: 'BEIGE ESTAMPADO', group: 'C' })
  assert.deepEqual(braListing(catalog, filters).products, [print])
  const card = braCard({ ...print, galleryViews: [], image: null }, filters)
  assert.equal(card.color, 'BEIGE ESTAMPADO')
  assert.equal(card.preview, undefined)
  assert.equal(card.link, '/product/3?size=38C&color=BEIGE+ESTAMPADO')
  const next = readBraFilters(writeBraFilters(search, { ...filters, color: 'NEGRO' }))
  assert.deepEqual(braListing(catalog, next).products, [black])
  assert.equal(braCard(black, next).preview, '/assets/negro')
})

test('URL filters round trip, clear safely and preserve unrelated parameters', () => {
  const initial = new URLSearchParams('utm_source=store&size=36B')
  const filters = { group: 'letters', size: 'XL', brand: ['Leonisa', 'Other'], style: ['Push-Up'],
    min: '0', max: '120', sort: 'price-low', show: 18 }
  const query = writeBraFilters(initial, filters)
  assert.deepEqual(readBraFilters(query), filters)
  assert.equal(initial.get('size'), '36B')
  assert.equal(writeBraFilters(query, { show: 9, sort: 'bestselling' }).toString(), 'utm_source=store')
  assert.deepEqual(readBraFilters(new URLSearchParams('show=-9&sort=bad&min=abc')), {})
  assert.deepEqual(braListing(catalog, readBraFilters(new URLSearchParams('size=368C'))).products, [])
})

test('reference search retains suffixes, tolerates spacing and finds sold-out references', () => {
  for (const reference of ['011654C', '011654 c', 'Ref. 011654  C']) {
    assert.deepEqual(braListing(catalog, { reference }).products, [print, black])
  }
  assert.deepEqual(braListing(catalog, { reference: '11654' }).products, [base, print, black])
  assert.deepEqual(braListing(catalog, { reference: '011968' }).products, [sold])
  assert.deepEqual(braListing(catalog, { reference: 'missing' }).products, [])
})

test('cup counts deduplicate products, and keep sizes and colors on the same sellable SKU', () => {
  assert.deepEqual(braListing(catalog).groups, [['B', 1], ['C', 3], ['letters', 1]])
  const result = braListing(catalog, { group: 'C', color: 'negro' })
  assert.deepEqual(result.products, [base, black])
  assert.deepEqual(result.sizes, [['38C', 2]])
  assert.deepEqual(result.groups, [['C', 2], ['letters', 1]])
  assert.deepEqual(result.colors, [{ name: 'BEIGE ESTAMPADO', count: 1 }, { name: 'NEGRO', count: 2 }])
  assert.deepEqual(braListing(catalog, { group: 'B', color: 'negro' }).products, [])
  assert.deepEqual(braListing(catalog, { reference: '011654C', color: 'BEIGE ESTAMPADO' }).groups, [['C', 1]])
  assert.deepEqual(braListing(catalog, { group: 'letters' }).sizes, [['XL', 1], ['2XL', 1]])
  assert.deepEqual(braListing([base, { ...black, variants: [sku('40 D', 'NEGRO')] }], { group: 'D' }).sizes, [['40D', 1]])
})

test('one preview, link, inventory and sizes all follow the same filters', () => {
  const card = braCard(base, { group: 'C' })
  assert.equal(card.link, '/product/2?size=38C&color=NEGRO')
  assert.equal(card.preview, '/assets/negro')
  assert.deepEqual(card.sizes, ['38C'])
  assert.equal(card.quantity, 1)
  assert.equal(braCard(base, { size: '38B' }).quantity, 2)
  assert.equal(braCard(base, { color: 'BEIGE' }).quantity, 3)
  assert.equal(braCard(base).preview, '/assets/beige')
  assert.equal(braCard(sold).quantity, 0)
  assert.equal(braCard(sold).link, '/product/9')
})

test('does not present an unverified cover as a selected color or substitute another color', () => {
  const untagged = { ...base, galleryViews: [] }
  assert.equal(braCard(untagged).referenceOnly, true)
  assert.equal(braCard(untagged, { color: 'NEGRO' }).preview, undefined)
  assert.equal(braCard(untagged, { size: '38C' }).preview, undefined)
  assert.equal(braCard(print, { color: 'BEIGE ESTAMPADO' }).preview, undefined)
  assert.equal(braCard({ ...black, galleryViews: [], image: '/images/photo-pending.svg' }).preview, undefined)
})
