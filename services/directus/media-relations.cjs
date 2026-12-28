/**
 * Explicit maintenance task for existing nullable file fields. Never run on startup.
 * Run with a Directus administrator token supplied by the deployment secret store.
 * No arguments = read-only inspection. --apply=pages.featured_image = one field.
 * Review a database backup and test on staging first. No public grants or item updates.
 */
const targets = ['pages.featured_image', 'products.image', 'categories.image', 'brands.logo', 'business_settings.logo']

function inspect(key, field, relations) {
  if (!targets.includes(key)) throw new Error('Unknown field')
  const [collection, name] = key.split('.')
  if (field?.collection !== collection || field?.field !== name ||
      field.type !== 'uuid' || field.schema?.is_nullable !== true ||
      !field.meta?.special?.includes('file') || !Array.isArray(relations)) {
    return 'review field definition'
  }
  const matches = relations.filter(r => r.collection === collection && r.field === name)
  if (matches.length === 1 && matches[0].related_collection === 'directus_files') return 'linked'
  if (matches.length || field.schema.foreign_key_table || field.schema.foreign_key_column) return 'review existing constraint'
  return 'missing relation'
}

async function task(request, args) {
  const key = args[0]?.startsWith('--apply=') ? args[0].slice(8) : null
  if (args.length && (args.length !== 1 || !targets.includes(key))) throw new Error('Expected no options or --apply=collection.field')
  const relations = await request('/relations')
  const results = {}
  for (const candidate of key ? [key] : targets) {
    const [collection, field] = candidate.split('.')
    const endpoint = '/fields/' + collection + '/' + field
    const state = inspect(candidate, await request(endpoint), relations)
    results[candidate] = state
    if (!key || state === 'linked') continue
    if (state !== 'missing relation') throw new Error(candidate + ': ' + state)
    // Let Directus validate the FK. Never clear or rewrite existing item values.
    await request('/relations', {
      collection, field, related_collection: 'directus_files',
      meta: { many_collection: collection, many_field: field, one_collection: 'directus_files' },
      schema: { on_delete: 'NO ACTION' }
    })
    const refreshed = await request('/relations')
    results[candidate] = inspect(candidate, await request(endpoint), refreshed)
    if (results[candidate] !== 'linked') throw new Error('Check the relationship in Studio before continuing')
  }
  return results
}

async function main() {
  const base = new URL(process.env.DIRECTUS_URL)
  const token = process.env.DIRECTUS_ADMIN_TOKEN
  if (!token || base.protocol !== 'https:' || base.username || base.password ||
      base.search || base.hash || base.pathname !== '/') throw new Error('Specify the HTTPS Directus origin and admin token in the environment')
  const request = async (path, body) => {
    const res = await fetch(base.origin + path, {
      method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(20000),
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    })
    if (!res.ok) throw new Error(path + ' returned HTTP ' + res.status)
    return (await res.json()).data
  }
  console.table(await task(request, process.argv.slice(2)))
}
module.exports = { inspect, task }
if (require.main === module) main().catch(error => {
  console.error('Media inspection stopped.', error.message)
  process.exitCode = 1
})
