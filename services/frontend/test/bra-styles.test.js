import test from 'node:test'
import assert from 'node:assert/strict'
import { braStyle } from '../src/data/braStyles.js'

test('finds the style by base reference, ignoring the cup suffix', () => {
  assert.equal(braStyle({ ref: 'REF 011970 C' }), 'Full Coverage')
  assert.equal(braStyle({ ref: 'REF 011841' }), 'Strapless, Push-Up, Wireless')
})
test('does not guess unknown references', () => {
  assert.equal(braStyle({ ref: 'REF 091044' }), null)
  assert.equal(braStyle({}), null)
})
test('a style saved in the CMS wins', () => {
  assert.equal(braStyle({ ref: 'REF 011970', style: 'Push-Up' }), 'Push-Up')
})
