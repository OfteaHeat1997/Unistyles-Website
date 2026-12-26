import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import './CatalogDialog.css'

export default function CatalogDialog({ title, onClose, className = '', children }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    const trigger = document.activeElement
    const previous = document.body.style.overflow
    dialog.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      dialog.close()
      document.body.style.overflow = previous
      if (trigger?.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])

  return createPortal(
    <dialog ref={ref} aria-label={title} className={'us-catalog-dialog ' + className}
      onCancel={event => { event.preventDefault(); onClose() }}
      onClick={event => { if (event.target === event.currentTarget) onClose() }}>
      <div className="us-dialog-body">
        <button type="button" className="us-dialog-close" onClick={onClose} aria-label="Close">×</button>
        {children}
      </div>
    </dialog>, document.body
  )
}
