import { useState, type ReactNode } from 'react'
import './avatar-image.css'

/**
 * Images that have loaded once on this page. A screen change mounts the header avatar again; one already in shows at
 * once (its stand-in stays under it until the new element reports the load), with no fade from the illustration.
 */
const loadedSources = new Set<string>()

/**
 * A user's avatar image (its thumbnail) with a stand-in under it until the image has loaded, and for good when it
 * fails: never an empty circle on a slow link (user decision 2026-11-29). The image fades in over the stand-in, which
 * then goes. The parent places both (it must be positioned: the stand-in fills it).
 */
export function AvatarImage({ src, alt = '', className, placeholder }: {
  src: string
  alt?: string
  className?: string
  /** What the place shows without an image (the default illustration, an icon). */
  placeholder: ReactNode
}) {
  const [settled, setSettled] = useState<{ src: string; ok: boolean } | null>(null)
  const loaded = settled?.src === src && settled.ok
  const failed = settled?.src === src && !settled.ok
  const known = !failed && loadedSources.has(src)
  return <>
    {!loaded && <span className="avatar-image-placeholder" aria-hidden="true">{placeholder}</span>}
    {!failed && <img src={src} alt={alt} className={className} data-avatar-image={loaded || known ? 'loaded' : 'pending'}
      onLoad={() => { loadedSources.add(src); setSettled({ src, ok: true }) }} onError={() => { loadedSources.delete(src); setSettled({ src, ok: false }) }} />}
  </>
}
