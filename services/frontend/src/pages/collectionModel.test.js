import test from 'node:test'
import assert from 'node:assert/strict'
import {
  brandKey, choices, collectionItem, matchesItem, needsSelection, priceBands, priceText,
  readFilters, remainingUnits, sortedMatches, sunFactor, unavailable, updateParams
} from './collectionModel.js'

const bands = priceBands()
const base = { id: 1, name: 'Example', price: 35, inStock: true, stockQuantity: 3 }
const item = (extra, category = 'perfume') => collectionItem({ ...base, ...extra }, category)

test('missing metadata stays blank and literal subtypes are not confused with ingredients', () => {
  const cream = item({ name: 'Triple Acción Max Anti Imperfecciones' }, 'cremas')
  assert.equal(cream.fields.type, '')
  assert.equal(cream.fields.concern, undefined)
  assert.equal(matchesItem(cream, { q: 'retinol' }, bands), false)
  assert.equal(item({ name: 'Herbal lotion' }, 'cremas').fields.type, '')
  assert.equal(item({ name: 'Avocado Face Cream' }, 'cremas').fields.type, 'Face')
  assert.equal(item({ name: 'Body Cream', applicationArea: 'hands' }, 'cremas').fields.type, 'hands')
  assert.equal(item({ name: 'Gold Ring' }, 'accesorios').fields.material, undefined)
  assert.equal(item({ name: 'Blue Him' }).fields.gender, undefined)
  assert.equal(item({ name: 'Efective' }, 'desodorantes').fields.type, '')
  assert.equal(item({ name: 'Gaia' }, 'limpieza-facial').fields.type, '')
})

test('literal types use words, classify sets first and do not default to a category', () => {
  assert.equal(item({ name: 'Clover Set - Necklace + Earrings' }, 'accesorios').fields.type, 'Sets')
  assert.equal(item({ name: 'Sunset Ring' }, 'accesorios').fields.type, 'Rings')
  assert.equal(item({ name: 'Exfoliante Triple Acción Max' }, 'limpieza-facial').fields.type, 'Exfoliators')
  assert.equal(item({ name: 'Loción Tónica Essential' }, 'limpieza-facial').fields.type, 'Toners')
  assert.equal(item({ name: 'Talcos Xtreme' }, 'desodorantes').fields.type, 'Talc')
})

test('SPF is explicit and values without a factor remain blank', () => {
  assert.equal(sunFactor({ spf: 30, name: 'SPF 100' }), 'SPF 30')
  assert.equal(sunFactor({ spf: '50+' }), 'SPF 50+')
  assert.equal(sunFactor({ name: 'Compact FPS 100' }), 'SPF 100')
  assert.equal(sunFactor({ name: 'Total Block Compact 100spf Nude' }), 'SPF 100')
  assert.equal(sunFactor({ name: 'Total Block SPF 50+ Spray' }), 'SPF 50+')
  assert.equal(sunFactor({ name: 'Total Block Compact Beige Claro' }), '')
  assert.equal(sunFactor({ name: 'Age 50+ lotion' }), '')
})

test('search accepts null brand, accents, ingredients, SKU and compact references', () => {
  const product = item({ ref: 'REF 011654 C', name: 'Acción', brand: null,
    variants: [{ sku: 'BRA-001' }], keyIngredients: 'Vitamina E' })
  for (const q of ['011654C', '  accion ', 'VITAMINA E', 'bra-001']) {
    assert.equal(matchesItem(product, { q }, bands), true, q)
  }
  assert.equal(matchesItem(product, { q: 'unknown' }, bands), false)
  assert.equal(brandKey("L'Bel"), brandKey('l-bel'))
  assert.equal(brandKey('Ésika'), brandKey('esika'))
})

test('exact family, gender and brand filtering never guess from product descriptions', () => {
  const products = [
    item({ name: 'Fresh Rose', fragranceFamily: 'fruity', gender: 'unisex', brand: { name: 'Ésika' } }),
    item({ name: 'Fruity Rose', brand: { name: 'Ésika Extra' } })
  ]
  assert.equal(sortedMatches(products, { family: 'fruity' }, bands).length, 1)
  assert.equal(sortedMatches(products, { brand: 'esika' }, bands).length, 1)
  assert.equal(sortedMatches(products, { gender: 'women' }, bands).length, 0)
  assert.equal(sortedMatches(products, { family: 'floral' }, bands).length, 0)
})

test('price boundaries never overlap, with no default 100 XCG limit', () => {
  for (const [low, high] of [[25, 35], [25, 40], [30, 60]]) {
    const ranges = priceBands(low, high)
    for (const price of [0.01, low - 0.01, low, high, high + 0.01, 130]) {
      const match = ranges.filter(range => range.matches(price))
      assert.equal(match.length, 1)
      if (price === low || price === high) assert.equal(match[0].value, 'mid')
    }
  }
  const products = [item({ price: null }), item({ price: 120 }), item({ price: 25 })]
  assert.equal(sortedMatches(products, {}, bands).length, 3)
  assert.deepEqual(sortedMatches(products, {}, bands, 'price-high').map(row => row.product.price), [120, 25, null])
  assert.equal(priceText(products[0].product), 'Price pending')
  assert.equal(sortedMatches(products, { min: '40', max: '30' }, bands).length, 0)
})

test('finder, availability and option counts agree with the resulting listing', () => {
  const items = [item({ price: 24, brand: 'Avon' }), item({ price: 30, brand: 'Avon' }),
    item({ price: 20, brand: 'Avon', stockQuantity: 0 }), item({ price: 21, brand: 'Other', inStock: false }),
    item({ price: null, brand: 'Other' }), item({ price: 20, brand: 'Other', inStock: undefined })]
  const filters = { price: 'low', stock: '1', brand: 'avon' }
  assert.equal(sortedMatches(items, filters, bands).length, 1)
  assert.deepEqual(choices(items, 'price', filters, bands).map(option => option.count), [1, 1, 0])
  assert.equal(choices(items, 'brand', filters, bands).find(option => option.value === 'other').count, 0)
})

test('URL filters, pagination, multi-material and clearing survive navigation', () => {
  const fields = ['price', 'brand', 'material', 'gender']
  const params = new URLSearchParams('gender=men&sort=name&show=24&utm_source=copy')
  const edited = updateParams(params, { material: ['gold', 'silver'], q: 'Gaia', brand: 'Ésika' })
  assert.equal(edited.has('show'), false)
  assert.deepEqual(readFilters(edited, fields), { gender: 'men', brand: 'esika', q: 'Gaia', material: ['gold', 'silver'] })
  assert.equal(matchesItem(item({ material: 'Silver' }), { material: ['gold', 'silver'] }, bands), true)
  assert.deepEqual(readFilters(updateParams(edited, {}, true), fields), {})
  assert.equal(updateParams(edited, {}, true).get('sort'), 'name')
  assert.equal(updateParams(edited, {}, true).get('utm_source'), 'copy')
})

test('direct purchase routes selectable products to detail and caps simple items by cart', () => {
  assert.equal(needsSelection(base), false)
  assert.equal(needsSelection({ ...base, size: 'L, XL' }), true)
  assert.equal(needsSelection({ ...base, category: { slug: 'panties' } }), true)
  assert.equal(needsSelection({ ...base, variants: [{ size: '38C' }] }), true)
  assert.equal(unavailable({ ...base, stockQuantity: 0 }), true)
  assert.equal(remainingUnits(base, [{ id: '1', quantity: 2 }, { id: 3, quantity: 7 }]), 1)
  assert.equal(remainingUnits(base, [{ id: 1, quantity: 8 }]), 0)
  assert.equal(remainingUnits({ ...base, stockQuantity: undefined }, []), null)
  assert.equal(remainingUnits({ ...base, inStock: false }, []), 0)
})
