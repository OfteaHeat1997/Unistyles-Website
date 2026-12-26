// Isolated preview entry. The regular site never loads the editor SDK or a CMS token.
import React, { useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider, useIsFetching } from '@tanstack/react-query'
import { apply, setAttr } from '@directus/visual-editing'
import Home from './pages/Home'
import { directusConfig } from './services/directusService'
import './storefront.css'
import './index.css'
import './styles/main.css'

const client = new QueryClient({defaultOptions:{queries:{retry: 1, refetchOnWindowFocus: false}}})

function Preview() {
  const fetching = useIsFetching()
  useEffect(() => {
    if (fetching || !directusConfig.enabled) return
    let cancelled = false
    let editor
    const handle = requestAnimationFrame(async () => {
      if (client.isFetching() || cancelled) return
      for (const el of document.querySelectorAll('[data-us-edit]')) {
        el.setAttribute('data-directus', setAttr(JSON.parse(el.dataset.usEdit)))
      }
      if (window.parent === window) return
      try {
        editor = await apply({
          directusUrl: directusConfig.url || window.location.origin,
          onSaved: () => { if (!cancelled) window.location.reload() }
        })
        if (cancelled) editor?.remove()
      } catch {
        if (!cancelled) document.getElementById('editor-warning').hidden = false
      }
    })
    return () => { cancelled = true; cancelAnimationFrame(handle); editor?.remove() }
  }, [fetching])

  // No link in the preview can navigate to a customer account or checkout.
  return <main onClickCapture={e => { if (e.target.closest('a')) e.preventDefault() }}>
    <Home />
  </main>
}

createRoot(document.getElementById('root')).render(
  <QueryClientProvider client={client}><MemoryRouter><Preview /></MemoryRouter></QueryClientProvider>
)
