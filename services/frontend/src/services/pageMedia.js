import { fileURL } from './homeContent.js'

// Rebuild images from verified Directus asset IDs. Never reuse arbitrary URLs,
// query credentials, inline handlers, or other markup supplied by rich text.
export function pageImage(src, base = '') {
  if (typeof src !== 'string' || !src || /[\\\u0000-\u001f]/.test(src)) return null
  const prefix = base.replace(/\/$/, '')
  let path = src
  if (prefix && path.startsWith(prefix + '/assets/')) path = path.slice(prefix.length)
  const match = /^\/assets\/([0-9a-f-]{36})(?:\.(?:png|jpe?g|webp|gif|avif))?(?:[/?#]|$)/i.exec(path)
  return match ? fileURL(match[1], prefix) : null
}
