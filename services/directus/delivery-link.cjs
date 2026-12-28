// Directus 11. Only change the module bar. No collection or permission changes.
const link = { type:'link', id:'unistyles-delivery', enabled:true, name:'Mis entregas',
  icon:'local_shipping', url:'https://unistylescuracao.com/admin/delivery' }

function plan(bar) {
  if (!Array.isArray(bar)) throw Error('Menú predeterminado sin personalizar. Añade el enlace desde Ajustes de Directus.')
  if (bar.some(item => item.type === 'link' && item.url?.replace(/\/$/, '') === link.url)) return null
  if (bar.some(item => item.id === link.id || item.name === link.name)) {
    throw Error('Ya existe una entrada con ese nombre o identificador. Revisa el menú.')
  }
  const next = [...bar]
  const index = next.findIndex(item => item.id === 'content' && item.type === 'module')
  next.splice(index + 1, 0, link)
  return next
}

async function install(request, apply) {
  const bar = await request()
  const next = plan(bar)
  if (!next) return 'El enlace ya existe.'
  if (!apply) return 'Vista previa. Se añadirá Mis entregas sin modificar las demás entradas.'
  if (JSON.stringify(await request()) !== JSON.stringify(bar)) throw Error('El menú cambió. Vuelve a revisar.')
  await request(next)
  if (plan(await request())) throw Error('No se pudo verificar el enlace guardado.')
  return 'Enlace verificado en Directus.'
}

async function settings(bar) {
  const token = process.env.DIRECTUS_SETTINGS_TOKEN
  if (!token) throw Error('Falta el secreto DIRECTUS_SETTINGS_TOKEN.')
  const response = await fetch('https://cms.unistylescuracao.com/settings?fields=module_bar', {
    method: bar ? 'PATCH' : 'GET', redirect:'error', signal:AbortSignal.timeout(15000),
    headers:{ Authorization:'Bearer ' + token, 'Content-Type':'application/json' },
    body: bar ? JSON.stringify({module_bar:bar}) : undefined
  })
  if (!response.ok) throw Error('Directus HTTP ' + response.status)
  if (!bar) return (await response.json()).data.module_bar
}

module.exports = {install}
if (require.main === module) {
  install(settings, process.argv[2] === '--apply').then(console.log).catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
}
