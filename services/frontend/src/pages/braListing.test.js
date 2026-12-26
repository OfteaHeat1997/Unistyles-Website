import test from 'node:test'
import assert from 'node:assert/strict'
import { braCard, braListing } from './braListing.js'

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
