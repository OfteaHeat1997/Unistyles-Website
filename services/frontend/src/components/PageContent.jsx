import { useMemo } from 'react'
import { studio } from '../services/homeContent'

// Rich text from Directus is parsed in a detached template. Only text is rendered.
export function readSections(value) {
  if (typeof value !== 'string' || !value.trim() || typeof document === 'undefined') return []
  const template = document.createElement('template')
  template.innerHTML = value
  const result = []
  for (const el of template.content.querySelectorAll('h2,h3,p,li')) {
    if (el.closest('script,style,template,svg,iframe,object')) continue
    const text = el.textContent.trim()
    if (text) result.push({ type: /^H[23]$/.test(el.tagName) ? 'heading' : 'paragraph', text })
  }
  return result
}
export function usePageSections(page) {
  return useMemo(() => readSections(page?.content), [page?.content])
}
export default function PageContent({page}) {
  const blocks = usePageSections(page)
  if (!blocks.length && !document.documentElement.hasAttribute('data-us-studio')) return null
  return <section className="store-page-copy" {...studio('pages', page?.id, 'content')}>
    {blocks.map((block, i) => block.type === 'heading' ? <h2 key={i}>{block.text}</h2> : <p key={i}>{block.text}</p>)}
  </section>
}
