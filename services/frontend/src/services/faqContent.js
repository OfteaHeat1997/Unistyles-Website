// The Rich Text page is parsed into plain heading/paragraph blocks upstream.
// Do not render HTML from Directus into FAQ answers.
export function faqEntries(blocks) {
  const entries = []
  for (const block of Array.isArray(blocks) ? blocks : []) {
    const text = typeof block?.text === 'string' ? block.text.trim() : ''
    if (!text) continue
    if (block.type === 'heading') {
      entries.push({ question: text, answers: [] })
    } else if (block.type === 'paragraph' && entries.length) {
      entries[entries.length - 1].answers.push(text)
    }
  }
  return entries.filter(entry => entry.answers.length > 0)
}
