import { useMemo } from 'react'
import { studio } from '../services/homeContent'
import { directusConfig } from '../services/directusService'
import { pageImage } from '../services/pageMedia'
import ProductImage from './ProductImage'

// Only text and known Directus photos leave this detached template.
export function readSections(value) {
  if (typeof value !== 'string' || !value.trim() || typeof document === 'undefined') return []
  const template = document.createElement('template')
  template.innerHTML = value
  const result = []
  template.content.querySelectorAll('script,style,template,svg,iframe,object,noscript').forEach(el => el.remove())
  for (const el of template.content.querySelectorAll('h2,h3,p,li,img')) {
    if (el.tagName === 'IMG') {
      const src = pageImage(el.getAttribute('src'), directusConfig.url)
      if (src) result.push({ type: 'image', src, alt: el.getAttribute('alt') || '' })
      continue
    }
    const copy = el.cloneNode(true)
    copy.querySelectorAll('h2,h3,p,li').forEach(child => child.remove())
    const text = copy.textContent.trim()
    if (text) result.push({ type: /^H[23]$/.test(el.tagName) ? 'heading' : 'paragraph', text })
  }
  return result
}
export function usePageSections(page) {
  return useMemo(() => readSections(page?.content), [page?.content])
}
export function PagePhoto({src, alt = ''}) {
  if (!src) return null
  return <ProductImage src={src} alt={alt} loading="lazy"
    style={{ display:'block', maxWidth:'100%', height:'auto', maxHeight:'70vh', margin:'22px auto', objectFit:'contain' }} />
}
export function PageBlocks({blocks}) {
  return blocks.map((block, i) => {
    if (block.type === 'image') return <PagePhoto key={i} src={block.src} alt={block.alt} />
    if (block.type === 'heading') return <h2 key={i}>{block.text}</h2>
    return <p key={i}>{block.text}</p>
  })
}
export default function PageContent({page}) {
  const blocks = usePageSections(page)
  if (!blocks.length && !page?.featuredImage && !document.documentElement.hasAttribute('data-us-studio')) return null
  return <section className="store-page-copy" {...studio('pages', page?.id, 'content')}>
    <PagePhoto src={page?.featuredImage} />
    <PageBlocks blocks={blocks} />
  </section>
}
