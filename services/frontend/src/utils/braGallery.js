import { normalizeBraColor, normalizeBraSize } from './braFilters.js'

const labels = {
  front: 'Front', back: 'Back', full: 'Full body', fit: 'Fit',
  side: 'Side', detail: 'Detail', angle: 'Angled view',
  outside: 'Outside', inside: 'Inside', main: 'Main photo'
}

// Directus gallery is a JSON field. Keep the primary photo in Image.
// A UUID alone remains valid. An entry with { id, view } can name the angle.
export function coverColor(product) {
  const views = product?.galleryViews || []
  const tagged = views.filter(photo => product.image && photo.url === product.image && normalizeBraColor(photo.color))
  if (tagged.length) {
    // Conflicting labels on the same asset are not usable as color evidence.
    const distinct = new Set(tagged.map(photo => normalizeBraColor(photo.color)))
    return distinct.size === 1 ? tagged[0].color : ''
  }
  // Existing BH sets start with the back of the cover. A detail, a later
  // back view or conflicting colors in that opening group are ambiguous.
  const first = views[0]
  if (first?.view !== 'back' || !normalizeBraColor(first.color)) return ''
  const color = normalizeBraColor(first.color)
  for (const photo of views) {
    if (photo.view === 'front') break
    if (photo.color && normalizeBraColor(photo.color) !== color) return ''
  }
  if (views.some(photo => photo.view === 'front' && normalizeBraColor(photo.color) === color)) return ''
  return first.color
}

// Choose the same variant on the card and the detail page for a size-only filter.
export function initialBraVariant(product, variants, requestedSize, color) {
  const size = normalizeBraSize(requestedSize)
  if (String(requestedSize ?? '').trim() && !size) return undefined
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
  const gallery = product?.galleryViews || []
  const category = product?.category?.slug || product?.categorySlug
  const isBra = category === 'bras'
  const requested = normalizeBraColor(color)
  const primary = isBra ? normalizeBraColor(coverColor(product)) : ''
  const wanted = requested || primary
  const byFile = new Map()
  const colors = new Set((product?.variants || []).map(v => normalizeBraColor(v?.color)).filter(Boolean))
  for (const photo of gallery) {
    const key = normalizeBraColor(photo.color)
    if (!key) continue
    colors.add(key)
    if (!byFile.has(photo.url)) byFile.set(photo.url, new Set())
    byFile.get(photo.url).add(key)
  }
  const add = (url, view, tone = '') => {
    if (typeof url !== 'string' || !url.trim() || seen.has(url) ||
        /(?:^|\/)images\/(?:photo-pending\.svg|placeholder\.jpg)(?:[?#]|$)/i.test(url)) return
    const tags = byFile.get(url)
    if (tags?.size > 1 || (wanted && tags?.size && !tags.has(wanted))) return
    seen.add(url)
    const label = Object.hasOwn(labels, view) ? labels[view] : 'View ' + (result.length + 1)
    result.push({ url, label: tone ? label + ' · ' + tone : label })
  }

  if (!isBra) {
    // The primary image is the outside of a compact only when an inside
    // photo exists. Other categories get a neutral label unless one was set.
    const cover = gallery.find(photo => photo.url === product?.image && photo.view)
    const compact = category === 'bloqueador' && gallery.some(photo => photo.view === 'inside')
    const limitToColor = !!wanted && byFile.size > 0
    if (!limitToColor || byFile.get(product?.image)?.has(wanted)) {
      add(product?.image, cover?.view || (compact ? 'outside' : 'main'), wanted ? '' : cover?.color)
    }
    for (const photo of gallery) {
      if (!limitToColor || byFile.get(photo.url)?.has(wanted)) {
        add(photo.url, photo.view, wanted ? '' : photo.color)
      }
    }
    return result
  }

  // Never reuse anonymous secondary views across multiple colorways.
  // An unidentified primary may still be shown explicitly as a reference.
  const hasNamedView = wanted && gallery.some(photo => normalizeBraColor(photo.color) === wanted)
  const includeCover = primary ? primary === wanted : !hasNamedView
  if (includeCover) add(product.image, 'front')
  for (const photo of gallery) {
    if (photo.color ? normalizeBraColor(photo.color) === wanted : includeCover && colors.size <= 1) {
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
    return [{ url: assetUrl(id), view: typeof photo?.view === 'string' ? photo.view : undefined,
      color: typeof photo?.color === 'string' ? photo.color.trim() : undefined }]
  })
}
