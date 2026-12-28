// Coolify numbers its PR previews. The CMS allows the production browser origin.
// Only anonymous reads on these previews use the restricted same-origin Nginx route.
export function catalogUrl(path, base, origin) {
  const preview = /^https:\/\/[1-9][0-9]*\.unistylescuracao\.com$/.test(origin)
  if (preview && base === 'https://cms.unistylescuracao.com') {
    return new URL('/store-catalog' + path, origin)
  }
  return new URL('/items' + path, base || origin)
}
