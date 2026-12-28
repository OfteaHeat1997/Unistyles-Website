// Separate entry. No store session, administrator credentials or client-side writes.
import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider, useIsFetching } from '@tanstack/react-query'
import { apply, setAttr } from '@directus/visual-editing'
import Home from './pages/Home'
import About from './pages/About'
import Contact from './pages/Contact'
import FAQ from './pages/FAQ'
import Shipping from './pages/Shipping'
import Privacy from './pages/Privacy'
import Terms from './pages/Terms'
import Footer from './components/Footer'
import { usePage } from './hooks/useProducts'
import { directusConfig } from './services/directusService'
import { pages, previewPage, studioTarget } from './services/studioNavigation'
import './storefront.css'
import './index.css'
import './styles/main.css'
import './styles/studio.css'

const screens = {home: Home, about: About, contact: Contact, faq: FAQ, shipping: Shipping, privacy: Privacy, terms: Terms}
const client = new QueryClient({defaultOptions:{queries:{retry: 1, refetchOnWindowFocus: false}}})
const key = previewPage(new URLSearchParams(location.search).get('page'))
const Screen = screens[key]
const cms = directusConfig.url || window.location.origin

function collectSections(root) {
  const sections = []
  const seen = new Set()
  for (const element of root.querySelectorAll('[data-us-edit]')) {
    const config = JSON.parse(element.dataset.usEdit)
    const target = studioTarget(config)
    if (!target) continue
    element.setAttribute('data-directus', setAttr(config))
    const id = target.path + ':' + config.fields.join(',') + ':' + (element.dataset.usSection || '')
    if (seen.has(id)) continue
    seen.add(id)
    const name = element.querySelector('.product-name, .shop-category-name')?.textContent ||
      element.getAttribute('aria-label') || element.querySelector('img')?.alt
    const named = ['brands', 'categories', 'products'].includes(config.collection)
    const label = named ? target.label + ' · ' + (name || config.item) : element.dataset.usSection || target.label
    sections.push({ ...target, id, label, element })
  }
  return sections
}

function Preview() {
  const fetching = useIsFetching()
  const { data: page } = usePage(key === 'home' ? null : key)
  const root = useRef(null)
  const [sections, setSections] = useState([])
  const [selected, setSelected] = useState('')
  const [collapsed, setCollapsed] = useState(false)
  const [warning, setWarning] = useState(false)
  const current = sections.find(s => s.id === selected)
  const path = current?.path || (key === 'home' ? '/admin/content/homepage' :
    studioTarget({collection: 'pages', item: page?.id})?.path || '/admin/content/pages')

  useEffect(() => {
    if (fetching || !directusConfig.enabled) return
    let cancelled = false
    let editor
    let handle
    let generation = 0
    let observer
    const mount = async () => {
      if (client.isFetching() || cancelled) return
      const revision = ++generation
      editor?.remove()
      const items = collectSections(root.current)
      setSections(items)
      if (window.parent === window) return
      try {
        const next = await apply({
          elements: items.map(item => item.element), directusUrl: cms,
          onSaved: () => { if (!cancelled) window.location.reload() }
        })
        if (cancelled || revision !== generation) next?.remove()
        else editor = next
      } catch {
        if (!cancelled) setWarning(true)
      }
    }
    const schedule = () => {
      cancelAnimationFrame(handle)
      handle = requestAnimationFrame(mount)
    }
    schedule()
    // Expanded product grids and carousel cards can change without another API request.
    observer = new MutationObserver(records => {
      if (records.some(r => r.type === 'attributes' ||
        [...r.addedNodes, ...r.removedNodes].some(n => n.nodeType === 1 &&
          (n.matches('[data-us-edit]') || n.querySelector('[data-us-edit]'))))) schedule()
    })
    observer.observe(root.current, {subtree:true, childList:true, attributes:true, attributeFilter:['data-us-edit']})
    return () => { cancelled = true; observer.disconnect(); cancelAnimationFrame(handle); editor?.remove() }
  }, [fetching])

  useEffect(() => {
    if (!current) return
    current.element.classList.add('us-selected-block')
    return () => current.element.classList.remove('us-selected-block')
  }, [current])

  function locate(section) {
    setSelected(section.id)
    if (window.matchMedia('(max-width: 760px)').matches) setCollapsed(true)
    requestAnimationFrame(() => section.element.scrollIntoView({block:'center', inline:'nearest'}))
  }

  return <>
    <div className="us-tools" lang="es">
      <button type="button" aria-controls="us-sections" aria-expanded={!collapsed}
        onClick={() => setCollapsed(!collapsed)}>{collapsed ? 'Ver secciones' : 'Ocultar secciones'}</button>
      <select value={key} aria-label="Página de la tienda" onChange={event => {
        location.search = '?page=' + previewPage(event.target.value)
      }}>
        {Object.entries(pages).map(([id,label]) => <option key={id} value={id}>{label}</option>)}
      </select>
      {directusConfig.enabled && <a href={cms + path} target="_blank" rel="noopener noreferrer">
        {current ? 'Abrir ficha' : key !== 'home' && !page?.id ? 'Abrir páginas' : 'Abrir en Directus'}
      </a>}
    </div>
    <div className={'us-preview' + (collapsed ? ' us-wide' : '')}>
      <aside id="us-sections" hidden={collapsed} lang="es">
        <h2>{pages[key]}</h2>
        <p>Elige una sección para ubicarla. Abre su ficha en Directus y, al volver, actualiza la vista.</p>
        {!directusConfig.enabled && <p role="alert">La conexión con Directus está desactivada.</p>}
        {warning && <p role="alert">El editor integrado no respondió. Usa el enlace a la ficha.</p>}
        {!fetching && key !== 'home' && !page?.id && <p role="status">No se cargó la ficha de esta página. Puedes ver texto de respaldo.</p>}
        {sections.map(s => <button key={s.id} type="button" aria-pressed={s.id === selected}
          onClick={() => locate(s)}>{s.label}</button>)}
        <button type="button" onClick={() => location.reload()}>Actualizar vista</button>
      </aside>
      <main ref={root} onClickCapture={e => { if (e.target.closest('a')) e.preventDefault() }}
        onSubmitCapture={e => { e.preventDefault(); e.stopPropagation() }}>
        <Screen />
        <Footer />
      </main>
    </div>
  </>
}

createRoot(document.getElementById('root')).render(
  <QueryClientProvider client={client}><MemoryRouter><Preview /></MemoryRouter></QueryClientProvider>
)
