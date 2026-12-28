import { BRANDS, CATEGORIES } from '../config.js'

// Only link to categories with a route in the storefront. An empty response
// also covers a failed CMS request. A non-empty list can hide every category.
const menuLabels = {
  bras: 'Bras', panties: 'Panties', shapewear: 'Shapewear',
  perfume: 'Fragrances', cremas: 'Creams & Lotions', bloqueador: 'Sunscreen',
  'limpieza-facial': 'Facial Care', desodorantes: 'Personal Care', accesorios: 'Accessories'
}

export function storeCategories(categories) {
  const links = new Map()
  for (const entry of categories?.length ? categories : CATEGORIES) {
    const slug = entry?.slug === 'colonias' ? 'perfume' : entry?.slug
    const fallback = CATEGORIES.find(category => category.slug === slug)
    if (!fallback || entry.showInMenu === false || links.has(slug)) continue
    const group = ['bras', 'panties', 'shapewear'].includes(slug)
      ? 'Lingerie' : slug === 'accesorios' ? 'Accessories' : 'Beauty'
    links.set(slug, {
      recordId: entry.id, slug, group, link: '/' + slug, name: (entry.id != null && entry.name?.trim()) || menuLabels[slug] || entry.name,
      image: entry.image, legacyImage: fallback.image
    })
  }
  return [...links.values()]
}

const brandKey = value => String(value || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '')

export function storeBrands(brands) {
  const links = new Map()
  for (const entry of brands?.length ? brands : BRANDS) {
    if (!entry || entry.featured === false) continue
    const brand = BRANDS.find(b => b.id === brandKey(entry.slug) || b.id === brandKey(entry.name))
    // Brand pages resolve slugs dynamically. New featured brands don't need a config edit.
    const live = typeof entry.slug === 'string' && /^[a-z0-9][a-z0-9_-]*$/i.test(entry.slug)
    const id = brand?.id || (live && entry.slug)
    if (!id || links.has(id) || (!brand && !entry.name?.trim())) continue
    const name = entry.name?.trim() || brand.name
    links.set(id, {
      ...brand, id, name, category: brand?.category || name,
      recordId: live ? entry.id : undefined, image: entry.logo,
      legacyImage: brand ? '/images/brand-' + brand.id + '.png' : undefined,
      link: '/brand/' + (live ? entry.slug : id)
    })
  }
  return [...links.values()]
}
