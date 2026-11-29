import { useEffect, useRef, type CSSProperties, type RefObject } from 'react'
import rewardCapsule from '@/assets/attendance/path/reward-capsule.webp'
import glowCapsule from '@/assets/capsule/capsule-upright.webp'
import glowCapsuleTilted from '@/assets/capsule/capsule-filled.webp'
import creditHero from '@/assets/credits/credit-hero.webp'
import pillCapsule from '@/assets/invite/invite-capsule.webp'

/**
 * What drifts behind the record card's right side: capsules, star coins and a heart, slowly bobbing, shifting a little
 * with the pointer (each by its depth). Placeholders until their own art exists (user decision 2026-11-29): 3D renders
 * already in the app (출석 reward capsule, the glowing capsules, 친구 초대's pill, the purple star coins cut out of the
 * 크레딧 hero art); no 3D heart exists yet, so the heart is a shaded SVG. A stage-up adds a capsule and two sparkles.
 * Still under reduced motion (capsule-record-card.css).
 */
type Floater = {
  id: string
  /** An image, or a crop of one (`crop`: x, y, width, height in the source's pixels). */
  src?: string
  crop?: { width: number; height: number; x: number; y: number; w: number; h: number }
  kind?: 'heart' | 'sparkle'
  levelUp?: boolean
}

const COIN_SOURCE = { width: 947, height: 691 }
const FLOATERS: readonly Floater[] = [
  { id: 'reward', src: rewardCapsule },
  { id: 'coin-a', src: creditHero, crop: { ...COIN_SOURCE, x: 80, y: 52, w: 166, h: 176 } },
  { id: 'glow', src: glowCapsule },
  { id: 'pill', src: pillCapsule },
  { id: 'coin-b', src: creditHero, crop: { ...COIN_SOURCE, x: 646, y: 494, w: 172, h: 168 } },
  { id: 'heart', kind: 'heart' },
  { id: 'glow-b', src: glowCapsuleTilted, levelUp: true },
  { id: 'spark-a', kind: 'sparkle', levelUp: true },
  { id: 'spark-b', kind: 'sparkle', levelUp: true },
]

export function RecordFloaters({ levelUp }: { levelUp: boolean }) {
  const root = useRef<HTMLDivElement>(null)
  useParallax(root)
  return (
    <div ref={root} className="capsule-record-floaters" data-levelup={levelUp || undefined} aria-hidden="true">
      {FLOATERS.filter((item) => levelUp || !item.levelUp).map((item) => (
        <span key={item.id} className={`capsule-record-floater capsule-record-floater--${item.id}`}>
          <FloaterArt item={item} />
        </span>
      ))}
    </div>
  )
}

function FloaterArt({ item }: { item: Floater }) {
  if (item.kind === 'heart') {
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
  if (item.kind === 'sparkle') {
    return (
      <svg className="capsule-record-floater-art" viewBox="0 0 24 24">
        <path fill="currentColor" d="M12 1.5c.5 5.6 4.9 10 10.5 10.5-5.6.5-10 4.9-10.5 10.5C11.5 16.9 7.1 12.5 1.5 12 7.1 11.5 11.5 7.1 12 1.5z" />
      </svg>
    )
  }
  if (item.crop) {
    const { width, height, x, y, w, h } = item.crop
    const style = {
      backgroundImage: `url(${item.src})`,
      backgroundSize: `${(width / w) * 100}% auto`,
      backgroundPosition: `${(x / (width - w)) * 100}% ${(y / (height - h)) * 100}%`,
      aspectRatio: `${w} / ${h}`,
    } as CSSProperties
    return <span className="capsule-record-floater-art capsule-record-floater-crop" style={style} />
  }
  return <img className="capsule-record-floater-art" src={item.src} alt="" decoding="async" draggable={false} />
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
