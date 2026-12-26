import test from 'node:test'
import assert from 'node:assert/strict'
import { changeBraVariant, coverColor, galleryViews, getBraViews, getProductViews, initialBraVariant } from './braGallery.js'
import { availableBraVariants } from './braFilters.js'

const front = '00000000-0000-4000-8000-000000000001'
const back = '00000000-0000-4000-8000-000000000002'
const full = '00000000-0000-4000-8000-000000000003'
const asset = id => '/assets/' + id
const bra = { category: {slug: 'bras'}, image: asset(front) }

test('a single BH photo stays usable and placeholders are never enlarged', () => {
  assert.deepEqual(getBraViews(bra), [{url: asset(front), label: 'Front'}])
  assert.deepEqual(getBraViews({...bra, image: '/images/photo-pending.svg'}), [])
  assert.deepEqual(getBraViews({...bra, category: {slug: 'cremas'}}), [])
})

test('filters invalid file references and accepts nested Directus files', () => {
  const valid = galleryViews([null, 'not-a-uuid', {id: '../invalid'}, {directus_files_id: {id: back}, view: 'back'}, full], asset)
  assert.deepEqual(valid.map(v => v.url), [asset(back), asset(full)])
  assert.deepEqual(galleryViews(null, asset), [])
})

test('deduplicates the cover and recognizes a real full-body view', () => {
  const galleryViewsList = galleryViews([front, {id: back, view: 'back'}, {id: full, view: 'full'}, back], asset)
  assert.deepEqual(getBraViews({...bra, galleryViews: galleryViewsList}).map(v => v.label), ['Front', 'Back', 'Full body'])
})

test('keeps color galleries separate regardless of spacing or case', () => {
  const item = {...bra, galleryViews: galleryViews([
    {id: back, color: 'BEIGE', view: 'back'},
    {id: full, color: 'Negro', view: 'front'}
  ], asset)}
  assert.equal(coverColor(item), 'BEIGE')
  assert.deepEqual(getBraViews(item).map(v => v.url), [asset(front), asset(back)])
  assert.deepEqual(getBraViews(item, ' negro ').map(v => v.url), [asset(full)])
  assert.deepEqual(getBraViews(item, 'BLANCO'), [])
})

test('size alone prefers the cover color when available, explicit filters take precedence', () => {
  const item = {...bra, galleryViews: [{color: 'BEIGE', view: 'back'}]}
  const variants = [{size: '36C', color: 'Negro'}, {size: '36C', color: 'Beige'}, {size: '38B', color: 'Blanco'}]
  assert.equal(initialBraVariant(item, variants, '36C'), variants[1])
  assert.equal(initialBraVariant(item, variants, '36C', 'NEGRO'), variants[0])
  assert.equal(initialBraVariant(item, variants, '38B'), variants[2])
  assert.equal(initialBraVariant(item, variants, '38B', 'BEIGE'), undefined)
})

test('sunscreen uses the exterior cover and the distinct interior photo only once', () => {
  const sunscreen = {
    category: { slug: 'bloqueador' }, image: asset(front),
    galleryViews: galleryViews([front, { id: back, view: 'inside' }, { id: back, view: 'inside' }], asset)
  }
  assert.deepEqual(getProductViews(sunscreen), [
    { url: asset(front), label: 'Outside' }, { url: asset(back), label: 'Inside' }
  ])
  assert.deepEqual(getProductViews({ ...sunscreen, category: { slug: 'cremas' } }), [
    { url: asset(front), label: 'Main photo' }, { url: asset(back), label: 'Inside' }
  ])
  assert.deepEqual(getProductViews({ ...sunscreen, image: '/images/photo-pending.svg',
    galleryViews: galleryViews([{ id: back, view: 'inside' }], asset) }),
    [{ url: asset(back), label: 'Inside' }])
})

test('the color of an explicitly tagged cover takes priority over another color’s back view', () => {
  const item = { ...bra, galleryViews: galleryViews([
    { id: back, view: 'back', color: 'BEIGE' }, { id: front, view: 'front', color: 'NEGRO' }
  ], asset) }
  assert.equal(coverColor(item), 'NEGRO')
  assert.deepEqual(getProductViews(item, 'BEIGE'), [{ url: asset(back), label: 'Back' }])
  assert.deepEqual(getProductViews(item, 'BLANCO'), [])
})

test('a tagged alternate front does not inherit the unlabelled cover', () => {
  const item = { ...bra, galleryViews: galleryViews([{ id: full, view: 'front', color: 'NEGRO' }], asset) }
  assert.deepEqual(getProductViews(item, 'NEGRO'), [{ url: asset(full), label: 'Front' }])
})

test('switches color across sizes, preferring the current size and never a sold-out SKU', () => {
  const variants = availableBraVariants({ variants: [
    { color: 'BEIGE', size: '36C', inStock: true, stockQuantity: 2 },
    { color: 'NEGRO', size: '38B', inStock: true, stockQuantity: 1 },
    { color: 'NEGRO', size: '36 C', inStock: true, stockQuantity: 1 },
    { color: 'BLANCO', size: '36C', inStock: false, stockQuantity: 0 },
    { color: 'BLANCO', size: '40B', inStock: true, stockQuantity: 1 }
  ] })
  const black = changeBraVariant(variants, variants[0], { color: ' negro ' })
  assert.equal(black.size, '36C')
  assert.equal(changeBraVariant(variants, black, { size: '38B' }), variants[1])
  const white = changeBraVariant(variants, black, { color: 'BLANCO' })
  assert.equal(white.size, '40B')
  assert.equal(initialBraVariant(bra, variants, white.size, white.color), white)
  assert.equal(changeBraVariant(variants, black, { color: 'ROJO' }), undefined)
})

test('non-BH galleries use actual Directus views with no duplicate cover or placeholder', () => {
  for (const slug of ['cremas', 'colonias', 'panties', 'shapewear', 'limpieza-facial', 'desodorantes', 'accesorios']) {
    const product = { category: { slug }, image: asset(front), galleryViews: galleryViews([
      front, { id: back, view: 'detail' }, back, { id: full, view: 'side' }
    ], asset) }
    assert.deepEqual(getProductViews(product), [
      { url: asset(front), label: 'Main photo' }, { url: asset(back), label: 'Detail' },
      { url: asset(full), label: 'Side' }
    ])
    assert.deepEqual(getProductViews({ ...product, image: '/images/photo-pending.svg', galleryViews: [] }), [])
  }
})

test('only an unambiguous initial back group can identify an otherwise untagged cover', () => {
  const image = (view, color, id = back) => ({ id, view, color })
  const check = photos => coverColor({ ...bra, galleryViews: galleryViews(photos, asset) })
  assert.equal(check([image('detail', 'BEIGE')]), '')
  assert.equal(check([image('front', 'RED'), image('back', 'RED', full)]), '')
  assert.equal(check([image('back', 'BEIGE'), image('back', 'RED', full)]), '')
  assert.equal(check([image('back', 'BEIGE'), image('front', 'BEIGE', full)]), '')
  assert.equal(check([image('back', 'BEIGE'), image('fit', 'beige', full)]), 'BEIGE')
})

test('conflicting file tags and anonymous secondary views never mix colors', () => {
  const product = { ...bra, variants: [{ color: 'BEIGE' }, { color: 'RED' }],
    galleryViews: galleryViews([
      { id: front, color: 'RED', view: 'front' }, { id: front, color: 'BEIGE', view: 'front' },
      { id: back, color: 'BEIGE', view: 'back' }, { id: full, view: 'fit' }
    ], asset) }
  assert.equal(coverColor(product), '')
  assert.deepEqual(getProductViews(product, 'RED'), [])
  assert.deepEqual(getProductViews(product, 'BEIGE'), [{ url: asset(back), label: 'Back' }])
  const clean = { ...product, galleryViews: product.galleryViews.slice(2) }
  assert.deepEqual(getProductViews(clean, 'BEIGE').map(view => view.url), [asset(front), asset(back)])
  assert.deepEqual(getProductViews(clean, 'RED'), [])
})

test('non-BH color galleries keep the selected color separate and label unfiltered views', () => {
  const product = { ...bra, category: { slug: 'panties' }, galleryViews: galleryViews([
    { id: front, view: 'front', color: 'Blue' }, { id: back, view: 'back', color: 'Red' }
  ], asset) }
  assert.deepEqual(getProductViews(product).map(view => view.label), ['Front · Blue', 'Back · Red'])
  assert.deepEqual(getProductViews(product, 'red'), [{ url: asset(back), label: 'Back' }])
  assert.deepEqual(getProductViews(product, 'white'), [])
})

test('a malformed deep link cannot silently select a different size', () => {
  const variants = [{ size: '38B', color: 'BEIGE' }]
  assert.equal(initialBraVariant(bra, variants, '368C', 'BEIGE'), undefined)
  assert.equal(initialBraVariant(bra, variants, '38 b', 'beige'), variants[0])
  assert.equal(initialBraVariant(bra, variants, null, null), variants[0])
})
