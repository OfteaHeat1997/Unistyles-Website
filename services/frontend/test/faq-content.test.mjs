import test from 'node:test'
import assert from 'node:assert/strict'
import { faqEntries } from '../src/services/faqContent.js'

test('Directus FAQ headings and paragraphs become collapsible questions', () => {
  assert.deepEqual(faqEntries([
    { type: 'heading', text: ' How do I order? ' },
    { type: 'paragraph', text: 'Choose your item.' },
    { type: 'paragraph', text: 'Check the price.' },
    { type: 'heading', text: ' Delivery? ' },
    { type: 'paragraph', text: 'Check your zone at checkout.' }
  ]), [
    { question: 'How do I order?', answers: ['Choose your item.', 'Check the price.'] },
    { question: 'Delivery?', answers: ['Check your zone at checkout.'] }
  ])
})

test('incomplete CMS questions do not overwrite the default FAQ', () => {
  assert.deepEqual(faqEntries(null), [])
  assert.deepEqual(faqEntries([
    { type: 'paragraph', text: 'No question yet' },
    { type: 'heading', text: 'Unfinished' },
    { type: 'paragraph', text: '   ' }
  ]), [])
})
