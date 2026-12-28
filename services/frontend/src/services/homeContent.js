// Home uses the existing Directus singletons. Store references, never product snapshots.
export const list = value => Array.isArray(value) ? value.filter(Boolean) : []
const text = value => typeof value === 'string' ? value.trim() : ''
export const localLink = (value, fallback = '/') => {
  const path = text(value)
  if (!/^\/(?![\\/])/.test(path) || /[\\\0-\x1f]/.test(path)) return fallback
  return path
}

export function fileURL(value, base = '') {
  const id = typeof value === 'string' ? value : value?.id
  return /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id) ? base + '/assets/' + id : null
}

export function slidesFrom(value, base = '') {
  return list(value).flatMap((row, index) => {
    if (row.visible === false || row.enabled === false) return []
    const file = row.video || row.image || row.file
    const type = row.video || /^video(?:\/|$)/i.test(row.type || row.media_type || file?.type || '') ? 'video' : 'image'
    const image = fileURL(file, base)
    if (!image) return []
    return [{
      id: row.id ?? index + 1, image, type, poster: fileURL(row.poster, base),
      title: text(row.title), titleLine2: text(row.titleLine2 || row.title_line_2),
      subtitle: text(row.subtitle), buttonText: text(row.buttonText || row.button_text),
      buttonLink: localLink(row.buttonLink || row.button_link, null),
      alt: text(row.alt), sortOrder: Number(row.sortOrder ?? row.sort_order ?? index)
    }]
  }).sort((a,b) => a.sortOrder - b.sortOrder)
}

export function promoFrom(value, base = '') {
  const row = (Array.isArray(value) ? value[0] : value) || {}
  return {
    enabled: row.enabled !== false,
    label: text(row.label), title: text(row.title), text: text(row.text || row.description),
    buttonText: text(row.button_text || row.buttonText),
    buttonLink: localLink(row.button_link || row.buttonLink, '/brand/leonisa'),
    alt: text(row.alt), image: fileURL(row.image, base),
    menuImage: fileURL(row.menu_image, base), aboutHero: fileURL(row.about_hero, base),
    aboutImage: fileURL(row.about_image, base), aboutJourney: fileURL(row.about_journey, base),
    brandsTitle: text(row.brands_title), categoriesTitle: text(row.categories_title),
    arrivalsTitle: text(row.arrivals_title), featuredTitle: text(row.featured_title)
  }
}

export function selection(value, key = 'product') {
  // Directus' native multiple-item picker saves { key, collection }.
  const collection = key === 'category' ? 'categories' : 'products'
  return [...new Set(list(value)
    .filter(entry => entry.collection == null || entry.collection === collection)
    .map(entry => entry.key ?? entry[key]?.id ?? entry[key] ?? entry.id ?? entry)
    .filter(id => /^(?:[1-9]\d{0,14}|[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12})$/i.test(String(id)))
    .map(String))].slice(0, 24)
}

export function inOrder(rows, ids) {
  const map = new Map(list(rows).map(row => [String(row.id), row]))
  return ids.map(id => map.get(String(id))).filter(Boolean)
}

// The regular storefront never loads the editor or accepts editing messages.
export function studio(collection, item, ...fields) {
  if (typeof document === 'undefined' || !document.documentElement.hasAttribute('data-us-studio')) return {}
  if (item == null && !['homepage', 'business_settings'].includes(collection)) return {}
  return { 'data-us-edit': JSON.stringify({collection, item: item ?? null, fields, mode: 'drawer'}) }
}
