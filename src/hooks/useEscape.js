import { useEffect, useEffectEvent } from 'react'

// Closes a menu or panel with the Escape key, which is also what the Android back button sends.
export function useEscape(active, onClose) {
  const close = useEffectEvent(onClose)
  useEffect(() => {
    if (!active) return
    const onKeyDown = e => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      close()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [active])
}
