// The preview links to Studio. Writes, login and access checks stay in Directus.
export const pages = {
  home: 'Portada', about: 'Sobre UniStyles', contact: 'Contacto', faq: 'Preguntas frecuentes',
  shipping: 'Entregas', privacy: 'Privacidad', terms: 'Términos y condiciones'
}

export function previewPage(value) {
  return Object.hasOwn(pages, value) ? value : 'home'
}

const labels = {
  homepage: {hero_slides: 'Fotos principales', new_arrivals: 'Novedades', featured_products: 'Destacados',
    featured_categories: 'Categorías de portada', promo_banner: 'Promoción y títulos'},
  pages: {title: 'Título', excerpt: 'Resumen', content: 'Contenido'},
  business_settings: {store_name: 'Nombre y logo', tagline: 'Descripción y logo', address: 'Dirección y contacto',
    social_links: 'Redes sociales', phone: 'Contacto y horarios', business_hours: 'Horarios'}
}

export function studioTarget({ collection, item, fields = [] }) {
  const multiple = { products: 'Producto', brands: 'Marca', categories: 'Categoría', pages: 'Página' }
  const single = collection === 'homepage' || collection === 'business_settings'
  if (!single && (!Object.hasOwn(multiple, collection) || item == null ||
    !/^[a-z0-9_-]+$/i.test(String(item)))) return null
  const path = '/admin/content/' + collection + (single ? '' : '/' + item)
  const label = labels[collection]?.[fields[0]] || multiple[collection] || 'Configuración'
  return { path, label }
}
