import { useEffect } from 'react'
import { useLocation } from 'react-router'
import { useBackend } from '@/features/backend/backend-context'
import { availableMates } from '@/features/mates/catalog'
import { pageTitle, titledMateId } from '@/app/page-title'

/** Mount inside the route Suspense boundary so the actual page is ready before moving focus. */
export function PageNavigation() {
  const { pathname } = useLocation()
  const { home } = useBackend()
  // The same lookup as MateDetailPage and ConnectionPage (/home's launch mates), so the title names the mate on screen.
  const mateId = titledMateId(pathname)
  const mateName = mateId ? availableMates(home).find(mate => mate.id === mateId)?.name : undefined

  useEffect(() => {
    document.title = pageTitle(pathname, mateName)
  }, [pathname, mateName])

  useEffect(() => {
    window.scrollTo(0, 0)
    const focus = () => {
      const main = document.getElementById('main-content')
      if (!main || main.closest('[data-loading-screen]')) return false
      main.tabIndex = -1
      main.focus({ preventScroll: true })
      return true
    }
    if (focus()) return
    // Initial authentication can resolve after this route has committed its loading screen.
    const observer = new MutationObserver(() => { if (focus()) observer.disconnect() })
    observer.observe(document.body, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [pathname])

  return null
}
