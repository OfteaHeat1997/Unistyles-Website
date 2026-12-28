import { catalogUrl } from './catalogUrl.js'
import { fileURL, inOrder, selection, promoFrom, slidesFrom } from './homeContent.js'
import { galleryViews } from '../utils/braGallery'

/**
 * Directus CMS API service for Unistyles Curacao.
 *
 * Replaces the Strapi-based strapiService.js. Function signatures and
 * returned shapes are intentionally identical so consumers (useProducts,
 * page components) don't need to change.
 *
 * Directus collections and field names use snake_case (set up in
 * services/directus/bootstrap.js). This module normalizes to the camelCase shape
 * the rest of the frontend already expects.
 */

// Static builds may have no /items proxy. An explicitly empty URL still selects same-origin.
const DEFAULT_CMS = import.meta.env.PROD ? 'https://cms.unistylescuracao.com' : '';
const DIRECTUS_URL = (import.meta.env.VITE_DIRECTUS_URL ?? DEFAULT_CMS).replace(/\/$/, '');
const USE_CMS = import.meta.env.VITE_USE_CMS !== 'false';

async function parseJsonResponse(response) {
  const ct = response.headers.get('content-type') || '';
  if (!ct.includes('application/json')) {
    throw new Error('Server returned non-JSON response');
  }
  return response.json();
}

function buildUrl(path, params = {}) {
  const url = catalogUrl(path, DIRECTUS_URL, window.location.origin);
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null) return;
    if (Array.isArray(value)) {
      url.searchParams.append(key, value.join(','));
    } else {
      url.searchParams.append(key, value);
    }
  });
  return url.toString();
}

// The store calls this page /perfume; the CMS category is still named colonias.
const cmsCategory = slug => slug === 'perfume' ? 'colonias' : slug;

function assetUrl(fileRef) {
  if (!fileRef) return null;
  // Directus returns either a UUID string or an expanded file object.
  const id = typeof fileRef === 'string' ? fileRef : fileRef.id;
  return id ? `${DIRECTUS_URL}/assets/${id}` : null;
}

function transformProduct(p) {
  if (!p) return null;
  const views = galleryViews(p.gallery, assetUrl);
  return {
    id: p.id,
    legacyId: p.legacy_id,
    name: p.name,
    slug: p.slug,
    ref: p.ref,
    description: p.description,
    price: p.price != null ? parseFloat(p.price) : null,
    compareAtPrice: p.compare_at_price != null ? parseFloat(p.compare_at_price) : null,
    image: assetUrl(p.image) || '/images/photo-pending.svg',
    gallery: views.map(photo => photo.url),
    galleryViews: views,
    variants: Array.isArray(p.variants) ? p.variants : [],
    color: p.color,
    size: p.size,
    style: p.style,
    compression: p.compression,
    material: p.material,
    badge: p.badge,
    inStock: p.in_stock === true && (p.stock_quantity == null || Number(p.stock_quantity) > 0) &&
      (!Array.isArray(p.variants) || !p.variants.length || p.variants.some(v => v?.inStock === true && Number(v.stockQuantity) > 0)),
    stockQuantity: p.stock_quantity == null ? undefined : Number(p.stock_quantity),
    featured: p.featured,
    gender: p.gender,
    fragranceFamily: p.fragrance_family,
    scentProfile: p.scent_profile,
    intensity: p.intensity,
    occasion: p.occasion,
    season: p.season,
    notes: { top: p.top_notes, middle: p.middle_notes, base: p.base_notes },
    topNotes: p.top_notes,
    middleNotes: p.middle_notes,
    baseNotes: p.base_notes,
    volume: p.volume,
    concentration: p.concentration,
    skinType: p.skin_type,
    skinConcern: p.skin_concern,
    applicationArea: p.application_area,
    texture: p.texture,
    keyIngredients: p.key_ingredients,
    spf: p.spf,
    dermatologistTested: p.dermatologist_tested,
    routineStep: p.routine_step,
    timeOfUse: p.time_of_use,
    category: p.category_id && typeof p.category_id === 'object'
      ? { id: p.category_id.id, name: p.category_id.name, slug: p.category_id.slug }
      : null,
    brand: p.brand_id && typeof p.brand_id === 'object'
      ? { id: p.brand_id.id, name: p.brand_id.name === 'Yambal' ? 'Yanbal' : p.brand_id.name, slug: p.brand_id.slug }
      : null,
  };
}

function transformCategory(c) {
  if (!c) return null;
  return {
    id: c.id,
    name: c.name,
    slug: c.slug,
    description: c.description,
    breadcrumb: c.breadcrumb,
    image: fileURL(c.image, DIRECTUS_URL),
    filterType: c.filter_type,
    filters: c.filters || [],
    sortOrder: c.sort_order,
    showInMenu: c.show_in_menu,
    productCount: Array.isArray(c.products) ? c.products.length : 0,
  };
}

function transformBrand(b) {
  if (!b) return null;
  return {
    id: b.id,
    name: b.name,
    slug: b.slug,
    description: b.description,
    logo: fileURL(b.logo, DIRECTUS_URL),
    website: b.website,
    country: b.country,
    featured: b.featured,
  };
}

const PRODUCT_FIELDS = '*,image,gallery,variants,category_id.*,brand_id.*';
const PRODUCT_LIST_FIELDS = 'id,legacy_id,slug,ref,name,description,price,compare_at_price,image,legacy_image,color,size,variants,style,compression,material,badge,in_stock,stock_quantity,featured,gender,fragrance_family,scent_profile,intensity,occasion,season,top_notes,middle_notes,base_notes,volume,concentration,skin_type,skin_concern,application_area,texture,key_ingredients,spf,dermatologist_tested,routine_step,time_of_use,sort_order,category_id.id,category_id.name,category_id.slug,brand_id.id,brand_id.name,brand_id.slug';

/**
 * Translate Strapi-style sort like "sortOrder:asc" / "name:desc" into
 * Directus's "sort_order" / "-name" field syntax.
 */
function translateSort(sort) {
  if (!sort) return null;
  const camelToSnake = (s) => s.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
  return sort
    .split(',')
    .map((token) => {
      const [field, direction] = token.split(':');
      const snake = camelToSnake(field.trim());
      return direction && direction.trim().toLowerCase() === 'desc' ? `-${snake}` : snake;
    })
    .join(',');
}

export async function fetchProducts(options = {}) {
  const { category, brand, featured, search, limit = 25, page = 1, sort = 'sortOrder:asc' } = options;

  const params = {
    fields: ['bras', 'bloqueador'].includes(category) ? PRODUCT_LIST_FIELDS + ',gallery' : PRODUCT_LIST_FIELDS,
    limit,
    page,
    sort: [translateSort(sort), 'id'].filter(Boolean).join(','),
    meta: 'filter_count',
  };
  if (search) {
    for (const [i, field] of ['name', 'ref', 'brand_id][name', 'description'].entries()) {
      params['filter[_or][' + i + '][' + field + '][_icontains]'] = search;
    }
  }
  if (category) params['filter[category_id][slug][_eq]'] = cmsCategory(category);
  if (brand) params['filter[brand_id][slug][_eq]'] = brand;
  if (featured !== undefined) params['filter[featured][_eq]'] = featured;

  const allPages = options.limit == null && options.page == null;
  const products = [];
  const seen = new Set();
  let total;
  while (true) {
    const res = await fetch(buildUrl('/products', params), { cache: 'no-store' });
    if (!res.ok) throw new Error('Failed to fetch products: ' + res.status);
    const data = await parseJsonResponse(res);
    if (!Array.isArray(data.data)) throw new Error('Invalid product response');
    total = data.meta?.filter_count == null ? undefined : Number(data.meta.filter_count);
    for (const row of data.data) {
      if (seen.has(row.id)) throw new Error('Duplicate product in pagination');
      seen.add(row.id);
      products.push(transformProduct(row));
    }
    if (!allPages || products.length >= total || data.data.length < limit) break;
    params.page++;
  }
  if (allPages && products.length < total) throw new Error('Incomplete product list');
  total ??= products.length;
  const pageSize = allPages ? products.length || limit : limit;
  return { products, pagination: { page, pageSize, total, pageCount: Math.ceil(total / pageSize) || 1 } };
}

export async function fetchProduct(idOrSlug) {
  const isNumeric = /^\d+$/.test(String(idOrSlug));

  // A transient CMS or network error must reach React Query for retry, not become a cached 404.
  if (isNumeric) {
    const url = buildUrl(`/products/${idOrSlug}`, { fields: PRODUCT_FIELDS });
    const res = await fetch(url, { cache: 'no-store' });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Failed to fetch product: ${res.status}`);
    const { data } = await parseJsonResponse(res);
    if (!data?.id) throw new Error('Invalid product response');
    return transformProduct(data);
  }

  for (const filterField of ['legacy_id', 'slug']) {
    const params = {
      fields: PRODUCT_FIELDS,
      [`filter[${filterField}][_eq]`]: idOrSlug,
      limit: 1,
    };
    const res = await fetch(buildUrl('/products', params), { cache: 'no-store' });
    if (!res.ok) throw new Error(`Failed to fetch product: ${res.status}`);
    const { data } = await parseJsonResponse(res);
    if (!Array.isArray(data)) throw new Error('Invalid product response');
    if (data.length) return transformProduct(data[0]);
  }
  return null;
}

export async function fetchCategories(options = {}) {
  const { showInMenu, includeProducts = false } = options;

  const fields = includeProducts ? '*,products.id' : '*';
  const params = { fields, sort: 'sort_order' };
  if (showInMenu !== undefined) params['filter[show_in_menu][_eq]'] = showInMenu;

  try {
    const res = await fetch(buildUrl('/categories', params));
    if (!res.ok) throw new Error(`Failed to fetch categories: ${res.status}`);
    const data = await parseJsonResponse(res);
    return data.data.map(transformCategory);
  } catch (e) {
    console.warn('Categories fetch failed:', e.message);
    return [];
  }
}

export async function fetchCategory(slug) {
  try {
    const res = await fetch(buildUrl('/categories', {
      fields: '*',
      'filter[slug][_eq]': cmsCategory(slug),
      limit: 1,
    }));
    if (!res.ok) throw new Error(`Failed to fetch category: ${res.status}`);
    const data = await parseJsonResponse(res);
    return data.data && data.data.length > 0 ? transformCategory(data.data[0]) : null;
  } catch (e) {
    console.warn('Category fetch failed:', e.message);
    return null;
  }
}

export async function fetchBrands(options = {}) {
  const { featured } = options;
  const params = { fields: '*', sort: 'name' };
  if (featured !== undefined) params['filter[featured][_eq]'] = featured;

  try {
    const res = await fetch(buildUrl('/brands', params));
    if (!res.ok) throw new Error(`Failed to fetch brands: ${res.status}`);
    const data = await parseJsonResponse(res);
    return data.data.map(transformBrand);
  } catch (e) {
    console.warn('Brands fetch failed:', e.message);
    return [];
  }
}

export async function fetchAvailableSelection() {
  const res = await fetch(buildUrl('/products', {
    fields: 'id,name,price,image,stock_quantity,in_stock,variants,category_id.name,category_id.slug,brand_id.name',
    'filter[in_stock][_eq]': true,
    'filter[stock_quantity][_gt]': 0,
    'filter[image][_nnull]': true,
    'filter[price][_gt]': 0,
    sort: 'sort_order,id', limit: 50
  }), { cache: 'no-store' });
  if (!res.ok) throw new Error('Could not load available items.');
  const { data } = await parseJsonResponse(res);
  if (!Array.isArray(data)) throw new Error('Invalid product selection.');
  const candidates = data.map(transformProduct).filter(p => p?.inStock && p.name && p.image !== '/images/photo-pending.svg');
  // Give each available collection a place before repeating a category.
  const selected = new Map();
  for (const product of candidates) {
    if (!selected.has(product.category?.slug)) selected.set(product.category?.slug, product);
  }
  return [...new Set([...selected.values(), ...candidates])].slice(0, 7);
}

export async function fetchHomepage() {
  try {
    const res = await fetch(buildUrl('/homepage', { fields: '*' }), { cache: 'no-store' });
    if (!res.ok) throw new Error(`Failed to fetch homepage: ${res.status}`);
    const data = await parseJsonResponse(res);
    const h = data.data || {};

    const featuredIds = selection(h.featured_products);
    const arrivalIds = selection(h.new_arrivals);
    const ids = [...new Set([...featuredIds, ...arrivalIds])];
    let products = [];
    if (ids.length) {
      // Refresh selected IDs once. Missing/deleted items simply drop out.
      try {
        const response = await fetch(buildUrl('/products', {
          fields: 'id,name,slug,ref,price,image,badge,in_stock,stock_quantity,variants,brand_id.name,category_id.name,category_id.slug',
          'filter[id][_in]': ids, limit: ids.length
        }), { cache: 'no-store' });
        if (!response.ok) throw new Error('Unable to load home selection');
        products = (await parseJsonResponse(response)).data.map(transformProduct);
      } catch (error) {
        console.warn('Home product selection unavailable:', error.message);
      }
    }
    return {
      id: h.id,
      heroSlides: slidesFrom(h.hero_slides, DIRECTUS_URL),
      featuredCategoryIds: selection(h.featured_categories, 'category'),
      featuredProducts: inOrder(products, featuredIds),
      newArrivals: inOrder(products, arrivalIds),
      promoBanner: promoFrom(h.promo_banner, DIRECTUS_URL),
      seoTitle: h.seo_title, seoDescription: h.seo_description
    };
  } catch (e) {
    console.warn('Homepage fetch failed:', e.message);
    return {
      heroSlides: [],
      featuredCategoryIds: [],
      featuredProducts: [],
      newArrivals: [],
      promoBanner: null,
      seoTitle: null,
      seoDescription: null,
    };
  }
}

export async function fetchPage(slug) {
  try {
    const res = await fetch(buildUrl('/pages', {
      fields: '*',
      'filter[slug][_eq]': slug,
      limit: 1,
    }));
    if (!res.ok) throw new Error(`Failed to fetch page: ${res.status}`);
    const data = await parseJsonResponse(res);
    if (!data.data || data.data.length === 0) return null;

    const page = data.data[0];
    return {
      id: page.id,
      title: page.title,
      slug: page.slug,
      content: page.content,
      excerpt: page.excerpt,
      featuredImage: fileURL(page.featured_image, DIRECTUS_URL),
      seoTitle: page.seo_title,
      seoDescription: page.seo_description,
    };
  } catch (e) {
    console.warn('Page fetch failed:', e.message);
    return null;
  }
}

export async function fetchBusinessSettings() {
  const fallback = {
    storeName: 'Unistyles',
    tagline: null,
    logo: null,
    email: null,
    phone: null,
    whatsappNumber: null,
    address: null,
    currency: 'XCG',
    currencySymbol: 'XCG',
    freeDeliveryThreshold: null,
    deliveryFee: null,
    deliveryZones: [],
    paymentMethods: [],
    socialLinks: {},
    businessHours: {},
    maintenanceMode: false,
    maintenanceMessage: null,
  };

  try {
    const res = await fetch(buildUrl('/business_settings', { fields: '*' }));
    if (!res.ok) throw new Error(`Failed to fetch settings: ${res.status}`);
    const data = await parseJsonResponse(res);
    const s = data.data || {};
    return {
      storeName: s.store_name || fallback.storeName,
      tagline: s.tagline,
      id: s.id,
      logo: fileURL(s.logo, DIRECTUS_URL),
      email: s.email,
      phone: s.phone,
      whatsappNumber: s.whatsapp_number,
      address: s.address,
      currency: s.currency || fallback.currency,
      currencySymbol: s.currency_symbol || fallback.currencySymbol,
      freeDeliveryThreshold: s.free_delivery_threshold != null ? parseFloat(s.free_delivery_threshold) : null,
      deliveryFee: s.delivery_fee != null ? parseFloat(s.delivery_fee) : null,
      deliveryZones: s.delivery_zones || [],
      paymentMethods: s.payment_methods || [],
      socialLinks: s.social_links || {},
      businessHours: s.business_hours || {},
      maintenanceMode: s.maintenance_mode || false,
      maintenanceMessage: s.maintenance_message,
    };
  } catch (e) {
    console.warn('Business settings fetch failed:', e.message);
    return fallback;
  }
}

export async function searchProducts(query, options = {}) {
  const search = query.trim()
  if (search.length < 2) return []
  const { products } = await fetchProducts(options.limit == null ? { search } : { search, ...options })
  return products
}

export const directusConfig = {
  url: DIRECTUS_URL,
  enabled: USE_CMS,
};

export default {
  fetchProducts,
  fetchProduct,
  fetchCategories,
  fetchCategory,
  fetchBrands,
  fetchHomepage,
  fetchPage,
  fetchBusinessSettings,
  searchProducts,
  config: directusConfig,
};
