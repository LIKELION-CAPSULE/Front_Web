import { useEffect, useLayoutEffect, useMemo, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import './tour-layer.css'

/**
 * The one owner of the tour's lock (in the main bundle, so it holds from the first frame — also while the controller's
 * chunk is still loading):
 *
 * - On mount the app is made inert and the page stops scrolling; on unmount (the tour ended, or the address lost
 *   `?tour`) both come back, once, and focus returns to where it was if nothing else took it.
 * - The tour UI lives in a manual popover (top layer) on <body>, above the app.
 */
export function TourLayer({ children }: { children: ReactNode }) {
  // The lock: set before the first paint, released once on unmount.
  useLayoutEffect(() => {
    const html = document.documentElement
    const overflow = html.style.overflow
    const focused = document.activeElement instanceof HTMLElement ? document.activeElement : null
    html.style.overflow = 'hidden'
    return () => {
      html.style.overflow = overflow
      for (const node of document.querySelectorAll('[data-tour-inert]')) {
        node.removeAttribute('inert')
        node.removeAttribute('data-tour-inert')
      }
      // Whoever ends the tour may move focus itself (「사용법 보기」, the mate list); otherwise it goes back.
      requestAnimationFrame(() => {
        const active = document.activeElement
        if ((!active || active === document.body) && focused?.isConnected) focused.focus({ preventScroll: true })
      })
    }
  }, [])

  const layer = useMemo(() => {
    const div = document.createElement('div')
    div.className = 'service-tour-layer'
    div.setAttribute('popover', 'manual')
    return div
  }, [])

  // A popover does not trap focus by itself: keep Tab inside the tour, including while loading.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !layer.isConnected) return
      const controls = [...layer.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]')]
        .filter((node) => typeof node.checkVisibility === 'function'
          ? node.checkVisibility({ visibilityProperty: true })
          : node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden')
      const first = controls[0]
      const last = controls.at(-1)
      if (!first || !last) return
      const active = document.activeElement
      if (!layer.contains(active) || active === (event.shiftKey ? first : last)) {
        event.preventDefault()
        event.stopPropagation()
        const destination = event.shiftKey ? last : first
        destination.focus({ preventScroll: true })
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [layer])

  useLayoutEffect(() => {
    document.body.append(layer)
    try { layer.showPopover() } catch { /* No popover support: the fixed layer still covers the page. */ }
    const blocked = [document.getElementById('root')].filter((node): node is HTMLElement => Boolean(node))
    for (const node of blocked) {
      if (node.hasAttribute('inert') && !node.hasAttribute('data-tour-inert')) continue // someone else's
      node.setAttribute('inert', '')
      node.setAttribute('data-tour-inert', '')
    }
    return () => {
      for (const node of blocked) {
        if (!node.hasAttribute('data-tour-inert')) continue
        node.removeAttribute('inert')
        node.removeAttribute('data-tour-inert')
      }
      try { layer.hidePopover() } catch { /* Already hidden. */ }
      layer.remove()
    }
  }, [layer])

  return createPortal(children, layer)
}
