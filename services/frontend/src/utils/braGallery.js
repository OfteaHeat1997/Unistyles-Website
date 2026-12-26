import { normalizeBraColor } from './braFilters.js'

const labels = {
  front: 'Front', back: 'Back', full: 'Full body', fit: 'Fit',
  side: 'Side', detail: 'Detail', angle: 'Angled view'
}

// Directus gallery is a JSON field. Keep the primary photo in Image.
// A UUID alone remains valid. An entry with { id, view } can name the angle.
export function coverColor(product) {
  return product?.galleryViews?.find(photo => photo.view !== 'front')?.color || ''
}

// Choose the same variant on the card and the detail page for a size-only filter.
export function initialBraVariant(product, variants, size, color) {
  const wanted = normalizeBraColor(color)
  const primary = normalizeBraColor(coverColor(product))
  const matches = variants.filter(v => (!size || v.size === size) &&
    (!wanted || normalizeBraColor(v.color) === wanted))
  return matches.find(v => normalizeBraColor(v.color) === primary) || matches[0]
}

export function getBraViews(product, color = '') {
  const result = []
  const seen = new Set()
  const add = (url, view) => {
    if (!url || seen.has(url) || /\/images\/(?:photo-pending\.svg|placeholder\.jpg)(?:[?#]|$)/i.test(url)) return
    seen.add(url)
    const label = Object.hasOwn(labels, view) ? labels[view] : 'View ' + (result.length + 1)
    result.push({ url, label })
  }
  if ((product?.category?.slug || product?.categorySlug) !== 'bras') return result
  const primary = normalizeBraColor(coverColor(product))
  const wanted = normalizeBraColor(color) || primary
  const gallery = product.galleryViews || []
  if (!primary || primary === wanted) add(product.image, 'front')
  for (const photo of gallery) {
    if (photo.color ? normalizeBraColor(photo.color) === wanted : !primary || primary === wanted) {
      add(photo.url, photo.view)
    }
  }
  return result
}

export function galleryViews(raw, assetUrl) {
  if (!Array.isArray(raw)) return []
  return raw.flatMap(photo => {
    const file = photo?.directus_files_id ?? photo
    const id = typeof file === 'string' ? file : file?.id
    if (typeof id !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) return []
    return [{ url: assetUrl(id), view: photo?.view, color: photo?.color }]
  })
}
