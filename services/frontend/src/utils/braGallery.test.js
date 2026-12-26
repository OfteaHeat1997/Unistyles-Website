import test from 'node:test'
import assert from 'node:assert/strict'
import { coverColor, galleryViews, getBraViews, initialBraVariant } from './braGallery.js'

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
