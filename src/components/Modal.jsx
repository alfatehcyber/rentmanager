import { X } from 'lucide-react'
import { useEffect, useEffectEvent, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { tx } from '../lib/i18n'

const sizes = { sm: 'sm:max-w-md', md: 'sm:max-w-lg', lg: 'sm:max-w-2xl', xl: 'sm:max-w-4xl' }

function Dialog({ onClose, title, children, size }) {
  const panel = useRef(null)
  const titleId = useId()
  const close = useEffectEvent(onClose)

  // Rendered outside #root, which becomes inert, so keyboard focus stays in the dialog.
  useEffect(() => {
    const root = document.getElementById('root')
    const opener = document.activeElement
    const onKeyDown = e => { if (e.key === 'Escape') close() }
    root.inert = true
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKeyDown)
    panel.current.focus()
    return () => {
      root.inert = false
      document.body.style.overflow = ''
      document.removeEventListener('keydown', onKeyDown)
      opener?.focus?.()
    }
  }, [])

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div
        ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        className={`relative bg-white rounded-t-2xl sm:rounded-xl shadow-2xl w-full max-h-[95dvh] sm:max-h-[90dvh] flex flex-col outline-none ${sizes[size]}`}
      >
        <div className="flex items-center justify-between p-4 sm:p-6 border-b border-gray-200 shrink-0">
          <h2 id={titleId} className="text-lg sm:text-xl font-semibold text-gray-800">{title}</h2>
          <button type="button" onClick={onClose} aria-label={tx('Close')} className="p-2 -m-1 hover:bg-gray-100 rounded-lg">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-4 sm:p-6 overflow-y-auto">{children}</div>
      </div>
    </div>,
    document.body
  )
}

export default function Modal({ isOpen, onClose, title, children, size = 'md' }) {
  return isOpen ? <Dialog onClose={onClose} title={title} size={size}>{children}</Dialog> : null
}
