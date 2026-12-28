const string = (value, fallback) => typeof value === 'string' && value.trim() ? value.trim() : fallback
const safeSocial = (value, domain, fallback) => {
  try { const url = new URL(value); if (url.protocol === 'https:' && !url.username && !url.password && (url.hostname === domain || url.hostname === 'www.' + domain)) return url.href } catch {}
  return fallback
}
export function profileContent(settings, fallback) {
  const social = settings?.socialLinks; const hours = settings?.businessHours
  return {
    storeName: string(settings?.storeName, fallback.name),
    tagline: string(settings?.tagline, 'Lingerie, beauty and accessories in Curaçao.'),
    location: string(settings?.address, fallback.location),
    social: Object.fromEntries(Object.keys(fallback.social).map(key => [key, safeSocial(social?.[key], key + '.com', fallback.social[key])])),
    hours: Object.fromEntries(Object.keys(fallback.hours).map(key => [key, string(hours?.[key], fallback.hours[key])]))
  }
}
