import { useEffect } from 'react'
import { useLocation } from 'react-router'
import { reloadIfPending } from './chunk-recovery'

/** A chunk reload put off during a call (chunk-recovery.ts) happens on the next screen change. */
export function ChunkReloadOnNavigate() {
  const { pathname } = useLocation()
  useEffect(() => { reloadIfPending(pathname) }, [pathname])
  return null
}
