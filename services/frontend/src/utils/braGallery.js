import { normalizeBraColor } from './braFilters.js'

const labels = {
  front: 'Front', back: 'Back', full: 'Full body', fit: 'Fit',
  side: 'Side', detail: 'Detail', angle: 'Angled view',
  outside: 'Outside', inside: 'Inside'
}

// Directus gallery is a JSON field. Keep the primary photo in Image.
// A UUID alone remains valid. An entry with { id, view } can name the angle.
export function coverColor(product) {
  const views = product?.galleryViews || []
  return views.find(photo => photo.url === product.image && photo.color)?.color ||
    views.find(photo => photo.view !== 'front' && photo.color)?.color || ''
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
  if ((product?.category?.slug || product?.categorySlug) !== 'bras') return []
  return getProductViews(product, color)
}

export function getProductViews(product, color = '') {
  const result = []
  const seen = new Set()
  const add = (url, view) => {
    if (!url || seen.has(url) || /\/images\/(?:photo-pending\.svg|placeholder\.jpg)(?:[?#]|$)/i.test(url)) return
    seen.add(url)
    const label = Object.hasOwn(labels, view) ? labels[view] : 'View ' + (result.length + 1)
    result.push({ url, label })
  }
  const category = product?.category?.slug || product?.categorySlug
  const gallery = product?.galleryViews || []
  if (category === 'bloqueador') {
    add(product.image, 'outside')
    for (const photo of gallery) add(photo.url, photo.view)
    return result
  }
  if (category !== 'bras') return result
  const primary = normalizeBraColor(coverColor(product))
  const wanted = normalizeBraColor(color) || primary
  // A named front photo is stronger evidence than an unlabelled cover.
  const hasNamedView = wanted && gallery.some(photo => normalizeBraColor(photo.color) === wanted)
  const includeCover = primary ? primary === wanted : !hasNamedView
  if (includeCover) add(product.image, 'front')
  for (const photo of gallery) {
    if (photo.color ? normalizeBraColor(photo.color) === wanted : includeCover) {
      add(photo.url, photo.view)
    }
  }
  return result
}

// Keep the other option when it exists. Otherwise choose a real SKU of the requested color or size.
export function changeBraVariant(variants, current, choice) {
  const byColor = choice.color !== undefined
  const options = variants.filter(v => byColor
    ? normalizeBraColor(v.color) === normalizeBraColor(choice.color)
    : v.size === choice.size)
  return options.find(v => byColor
    ? v.size === current?.size
    : normalizeBraColor(v.color) === normalizeBraColor(current?.color)) || options[0]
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
