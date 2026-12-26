import test from 'node:test'
import assert from 'node:assert/strict'
import { availableBraVariants, braProductLink, filterBraProducts, normalizeBraSize, soldOutBraColors } from './braFilters.js'

const variant = (size, color, stockQuantity = 1, inStock = true) => ({ size, color, stockQuantity, inStock })
const catalog = [
  { id: 1, variants: [variant('36 C', 'BEIGE'), variant('38 B', 'NEGRO'), variant('36C', 'NEGRO', 0)] },
  { id: 2, variants: [variant('36C', ' Beige '), variant('36  C', 'DARK  RED'), variant(' xl ', 'BEIGE')] },
  { id: 3, variants: [variant('368C', 'BEIGE'), variant('L', 'ROJO', 1, false)] },
  { id: 4, inStock: false, variants: [variant('L', 'ROJO')] },
  { id: 5, size: 'L, XL', color: 'BEIGE' }
]

test('normalizes sizes without guessing a malformed size or matching a list', () => {
  assert.equal(normalizeBraSize(' 36  c '), '36C')
  assert.equal(normalizeBraSize('x l'), 'XL')
  for (const value of ['368C', '36 C, 36 B', '36', 'C', '', null]) {
    assert.equal(normalizeBraSize(value), '')
  }
})

test('filters out unavailable products, disabled variants and unknown or nonpositive stock', () => {
  const product = { variants: [
    variant('S', 'BLUE', -1), variant('M', 'BLUE', null), variant('XL', 'BLUE', 'N/A'),
    { size: 'M', inStock: true }, null, variant('38 c', '  dark   red ', '2')
  ] }
  assert.deepEqual(availableBraVariants(product), [variant('38C', 'dark red', '2')])
  for (const product of catalog.slice(2)) assert.deepEqual(availableBraVariants(product), [])
})

test('011473 marks green and grey sold out without hiding other colors or sizes', () => {
  const model = { variants: [
    variant('36B', 'BEIGE'), variant('38B', 'BEIGE', 0, false),
    variant('36 B', 'VERDE', 0, false), variant('36 B', 'GRIS', 0, false),
    variant('38B', ' gris ', 0, false), variant('368C', 'ROJO', 0, false)
  ] }
  assert.deepEqual(soldOutBraColors(model).map(c => c.toUpperCase()), ['VERDE', 'GRIS'])
  assert.equal(filterBraProducts([model], '36B', 'VERDE').products.length, 0)
  assert.deepEqual(filterBraProducts([model], '36B').colors, [{ name: 'BEIGE', count: 1 }])
  model.variants.push(variant('38B', 'VERDE'))
  assert.deepEqual(soldOutBraColors(model).map(c => c.toUpperCase()), ['GRIS'])
})

test('counts distinct products per size and color, leaving the full unfiltered catalog visible', () => {
  const result = filterBraProducts(catalog)
  assert.deepEqual(result.products, catalog)
  assert.deepEqual(result.sizes, [['36C', 2], ['38B', 1], ['XL', 1]])
  assert.deepEqual(result.colors, [
    { name: 'BEIGE', count: 2 }, { name: 'DARK RED', count: 1 }, { name: 'NEGRO', count: 1 }
  ])
})

test('size and color must match a single variant with stock, in either selection order', () => {
  assert.deepEqual(filterBraProducts(catalog, '36 C', 'negro').products, [])
  assert.deepEqual(filterBraProducts(catalog, '', ' negro ').sizes, [['38B', 1]])
  assert.deepEqual(filterBraProducts(catalog, '36C').colors.map(c => c.name), ['BEIGE', 'DARK RED'])
  assert.deepEqual(filterBraProducts(catalog, '36C', 'dark  red').products, [catalog[1]])
  assert.deepEqual(filterBraProducts(catalog, 'L').products, [])
  assert.deepEqual(filterBraProducts(catalog, 'XL').products, [catalog[1]])
})

test('detail links include only active filters and encode the original color safely', () => {
  assert.equal(braProductLink(catalog[0]), '/product/1')
  assert.equal(braProductLink(catalog[0], '36 c'), '/product/1?size=36C')
  assert.equal(braProductLink(catalog[0], '', 'DARK RED'), '/product/1?color=DARK+RED')
  assert.equal(braProductLink(catalog[0], 'm', 'RED & BLUE'), '/product/1?size=M&color=RED+%26+BLUE')
})
