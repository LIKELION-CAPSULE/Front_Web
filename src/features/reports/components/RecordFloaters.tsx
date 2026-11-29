import { useEffect, useRef, type CSSProperties, type RefObject } from 'react'
import { RECORD_FLOATERS, type RecordFloater } from '../record-floaters'

/** Draws `RECORD_FLOATERS` (record-floaters.ts) beside the record card, with the pointer parallax. */
export function RecordFloaters({ levelUp, items = RECORD_FLOATERS }: { levelUp: boolean; items?: readonly RecordFloater[] }) {
  const root = useRef<HTMLDivElement>(null)
  useParallax(root)
  return (
    <div ref={root} className="capsule-record-floaters" data-levelup={levelUp || undefined} aria-hidden="true">
      {items.filter((item) => levelUp || !item.levelUp).map((item) => (
        <span
          key={item.id}
          className="capsule-record-floater"
          data-floater={item.id}
          data-shape={'shape' in item.art ? item.art.shape : undefined}
          data-narrow={item.narrow ? '' : undefined}
          style={floaterStyle(item)}
        >
          <FloaterArt art={item.art} />
        </span>
      ))}
    </div>
  )
}

function floaterStyle(item: RecordFloater): CSSProperties {
  return {
    '--x': item.x,
    '--y': item.y,
    '--size': `${item.size}px`,
    '--depth': item.depth,
    '--tilt': `${item.tilt ?? 0}deg`,
    '--float-duration': `${item.duration ?? 7}s`,
    '--float-delay': `${item.delay ?? 0}s`,
    ...(item.narrow
      ? { '--narrow-right': `${item.narrow.right}px`, '--narrow-top': `${item.narrow.top}px`, '--narrow-size': `${item.narrow.size}px` }
      : {}),
  } as CSSProperties
}

function FloaterArt({ art }: { art: RecordFloater['art'] }) {
  if ('shape' in art && art.shape === 'heart') {
    return (
      <svg className="capsule-record-floater-art" viewBox="0 0 24 24">
        <defs>
          <radialGradient id="capsule-record-heart-shade" cx="35%" cy="30%" r="75%">
            <stop offset="0" style={{ stopColor: 'var(--color-text-accent-hover)' }} />
            <stop offset="0.55" style={{ stopColor: 'var(--color-primary)' }} />
            <stop offset="1" style={{ stopColor: 'var(--color-primary-active)' }} />
          </radialGradient>
        </defs>
        <path fill="url(#capsule-record-heart-shade)" d="M12 21s-7.6-4.7-9.3-9.7A5 5 0 0 1 12 6.4a5 5 0 0 1 9.3 4.9C19.6 16.3 12 21 12 21z" />
        <ellipse cx="8" cy="9.6" rx="2.2" ry="1.3" style={{ fill: 'var(--color-ink)' }} opacity="0.55" transform="rotate(-30 8 9.6)" />
      </svg>
    )
  }
  if ('shape' in art) {
    return (
      <svg className="capsule-record-floater-art" viewBox="0 0 24 24">
        <path fill="currentColor" d="M12 1.5c.5 5.6 4.9 10 10.5 10.5-5.6.5-10 4.9-10.5 10.5C11.5 16.9 7.1 12.5 1.5 12 7.1 11.5 11.5 7.1 12 1.5z" />
      </svg>
    )
  }
  if ('crop' in art) {
    const { width, height, x, y, w, h } = art.crop
    const style = {
      backgroundImage: `url(${art.image})`,
      backgroundSize: `${(width / w) * 100}% auto`,
      backgroundPosition: `${(x / (width - w)) * 100}% ${(y / (height - h)) * 100}%`,
      aspectRatio: `${w} / ${h}`,
    } as CSSProperties
    return <span className="capsule-record-floater-art capsule-record-floater-crop" style={style} />
  }
  return <img className="capsule-record-floater-art" src={art.image} alt="" decoding="async" draggable={false} />
}

/**
 * The pointer's place on the screen as `--pointer-x` / `--pointer-y` (−1…1) on the floaters, once a frame at most;
 * each floater moves by it times its depth (the stylesheet). Nothing under reduced motion or without a fine pointer.
 */
function useParallax(root: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const element = root.current
    if (!element || typeof window.matchMedia !== 'function') return
    const motion = window.matchMedia('(prefers-reduced-motion: no-preference) and (pointer: fine)')
    let frame = 0
    let x = 0
    let y = 0
    const paint = () => {
      frame = 0
      element.style.setProperty('--pointer-x', x.toFixed(3))
      element.style.setProperty('--pointer-y', y.toFixed(3))
    }
    const onMove = (event: PointerEvent) => {
      if (!motion.matches) return
      x = (event.clientX / window.innerWidth) * 2 - 1
      y = (event.clientY / window.innerHeight) * 2 - 1
      if (!frame) frame = requestAnimationFrame(paint)
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onMove)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [root])
}
