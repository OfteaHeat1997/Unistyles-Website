// Run: node --test src/utils/braFilters.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseSizes, parseColours, toBra, filterBras, countOption, availableSizes } from './braFilters.js'

const bras = [
  { ref: 'REF 011970 C', size: '38 C, 36 C, 40 C', color: 'NEGRO', price: 130 },
  { ref: 'REF 091044', size: 'S, XL, M, L', color: 'NEGRO', price: 110 },
  { ref: 'REF 71332', size: '40 B, 38 B, 34  B, 36 B, 40B', color: 'BLANCO, BERDE', price: 95 }
].map(toBra)

test('same size with different spacing becomes one, in order', () => {
  assert.deepEqual(parseSizes('38B, 40 B, 38C, 36B, 36  B, 34 B'), ['34B', '36B', '38B', '38C', '40B'])
})
test('invalid sizes are dropped, not guessed', () => {
  assert.deepEqual(parseSizes('368C'), [])
})
test('letter sizes keep natural order', () => {
  assert.deepEqual(parseSizes('XXL, S, XL, M'), ['S', 'M', 'XL', 'XXL'])
})
test('Spanish names, typos and prints', () => {
  assert.deepEqual(parseColours('BEIBE, BEIGE, BERDE, BEIGE STAMPADO').map(c => c.name), ['Beige', 'Green', 'Beige print'])
  assert.deepEqual(parseColours('DARK RED').map(c => c.group), ['Red'])
})
test('size L does not match XL-only bras and vice versa', () => {
  const xlOnly = toBra({ ref: 'x', size: 'XL' })
  assert.equal(filterBras([xlOnly], { size: ['L'] }).length, 0)
})
test('AND between groups, OR inside a group', () => {
  assert.equal(filterBras(bras, { size: ['36C', '36B'] }).length, 2)
  assert.equal(filterBras(bras, { size: ['36C', '36B'], colour: ['Black'] }).length, 1)
})
test('option counts ignore their own group', () => {
  assert.equal(countOption(bras, { size: ['36C'] }, 'size', '36B'), 1)
  assert.equal(countOption(bras, { size: ['36C'] }, 'colour', 'White'), 0)
})
test('style: base reference map, product value wins', () => {
  assert.deepEqual(bras[0].styles, ['full-coverage'])
  assert.deepEqual(bras[1].styles, [])
  assert.deepEqual(toBra({ ref: 'REF 011970', style: 'Push-Up' }).styles, ['push-up'])
})
test('sizes are split into band+cup and letters', () => {
  assert.deepEqual(availableSizes(bras).letter, ['S', 'M', 'L', 'XL'])
})
