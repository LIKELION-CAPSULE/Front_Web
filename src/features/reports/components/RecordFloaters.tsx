import { useEffect, useMemo, useRef, type CSSProperties, type RefObject } from 'react'
import { pickRecordFloaters, type PlacedFloater } from '../record-floater-pick'
import { FLOATER_IMAGES } from '../record-floaters'

/**
 * The glass pictures drifting around the record card's right side (the strip to the screen's edge, and over its top
 * and bottom corners): the pictures picked for this record (`seed`, the connection id: record-floater-pick.ts) in the
 * fixed slots, slowly bobbing and shifting a little with the pointer (each by its depth), never over the card. Still
 * under reduced motion (capsule-record-card.css).
 */
export function RecordFloaters({ seed, levelUp }: { seed: string; levelUp: boolean }) {
  const root = useRef<HTMLDivElement>(null)
  const floaters = useMemo(() => pickRecordFloaters(seed, levelUp), [seed, levelUp])
  useParallax(root)
  return (
    <div ref={root} className="capsule-record-floaters" data-levelup={levelUp || undefined} aria-hidden="true">
      {floaters.map((floater) => (
        <span
          key={floater.slot.id}
          className="capsule-record-floater"
          data-floater={floater.piece}
          data-kind={floater.slot.kind}
          data-narrow={floater.slot.narrow ? '' : undefined}
          style={floaterStyle(floater)}
        >
          <FloaterImage floater={floater} />
        </span>
      ))}
    </div>
  )
}

function FloaterImage({ floater }: { floater: PlacedFloater }) {
  const image = FLOATER_IMAGES[floater.piece]
  return (
    <img
      className="capsule-record-floater-art"
      src={image.src}
      srcSet={image.small ? `${image.small} 256w, ${image.src} 512w` : undefined}
      sizes={`${floater.slot.size}px`}
      alt=""
      decoding="async"
      draggable={false}
    />
  )
}

function floaterStyle({ slot }: PlacedFloater): CSSProperties {
  return {
    '--x': slot.x,
    '--y': slot.y,
    '--dy': `${slot.dy ?? 0}px`,
    '--blur': `${slot.blur ?? 0}px`,
    '--size': `${slot.size}px`,
    '--depth': slot.depth,
    '--tilt': `${slot.tilt ?? 0}deg`,
    '--float-duration': `${slot.duration ?? 7}s`,
    '--float-delay': `${slot.delay ?? 0}s`,
    ...(slot.narrow
      ? { '--narrow-right': `${slot.narrow.right}px`, '--narrow-top': `${slot.narrow.top}px`, '--narrow-size': `${slot.narrow.size}px` }
      : {}),
  } as CSSProperties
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
