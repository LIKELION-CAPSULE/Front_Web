import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useLocation } from 'react-router'
import { capsuleLogo } from '@/shared/design/brand-logo'
import { useReducedMotion } from '@/shared/lib/use-reduced-motion'
import { number } from '@/shared/lib/format'
import { useDemo } from '@/features/demo/demo-context'
import { useCreditDisplay } from '@/features/attendance/use-credit-display'
import { supportsWebGL } from '@/features/records/capsule-board/capsule-board-view'
import { BANKBOOK_MOTION, type BankbookMotion } from '../bankbook/bankbook-motion'
import type { BankbookSceneController, BankbookStats } from '../bankbook/bankbook-scene'

/**
 * `pending`: the art box holds its place (the glow only) while the 3D chunk and its first frame load; `webgl`: the
 * real-time bankbook; `fallback` (no WebGL, a lost context, the chunk failed): the same open bankbook in CSS.
 */
type RenderMode = 'pending' | 'webgl' | 'fallback'

/** Development only: the scene's draw stats for checks (`window.__bankbook.stats()`). */
const exposeScene = import.meta.env.DEV
  ? (controller: { stats: () => BankbookStats } | null) => {
      const target = window as unknown as { __bankbook?: unknown }
      if (controller) target.__bankbook = controller
      else delete target.__bankbook
    }
  : undefined

/** Development only: `?bankbook=static` shows the CSS fallback, to check it without turning WebGL off. */
const forcedStatic = (search: string) => import.meta.env.DEV && new URLSearchParams(search).get('bankbook') === 'static'

/**
 * 캡슐 크레딧 통장: the art beside the balance on 내 크레딧 (bankbook-scene.ts). It falls in turning and lands closed;
 * a click (or Enter / Space) opens its cover and writes the nickname and the balance on the inside page, another
 * closes it. Hovering lifts the closed cover a little; the book tilts with the pointer over the stage. The pictures
 * are decorative (the balance is written out in the card beside it); the button over them carries the action.
 *
 * The nickname and the balance come from the session (profile name, the header's credit figure) unless given.
 */
export function CreditBankbook({ nickname, balance, motion = BANKBOOK_MOTION }: {
  nickname?: string
  balance?: number
  motion?: BankbookMotion
}) {
  const { state } = useDemo()
  const { value: shownCredits } = useCreditDisplay()
  const name = nickname ?? state.profile.name ?? ''
  const total = balance ?? shownCredits ?? 0
  const reduced = useReducedMotion()
  const { search } = useLocation()
  const art = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const glass = useRef<HTMLSpanElement>(null)
  const scene = useRef<BankbookSceneController | null>(null)
  const [startedAt] = useState(() => performance.now())
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<RenderMode>(() => (forcedStatic(search) || !supportsWebGL() ? 'fallback' : 'pending'))
  // Latest values for the scene, which is created once (after its chunk loads).
  const latest = useRef({ name, total, reduced, motion, open })
  useEffect(() => {
    latest.current = { name, total, reduced, motion, open }
  })

  const failed = mode === 'fallback'
  useEffect(() => {
    const hostElement = host.current
    const artElement = art.current
    if (failed || !hostElement || !artElement) return
    let cancelled = false
    let onScreen = true
    const updateRunning = () => scene.current?.setRunning(onScreen && document.visibilityState === 'visible')
    const observer = new IntersectionObserver((entries) => {
      onScreen = entries.some((entry) => entry.isIntersecting)
      updateRunning()
    })
    observer.observe(hostElement)
    document.addEventListener('visibilitychange', updateRunning)
    const setGlass = (amount: number) => glass.current?.style.setProperty('--bankbook-glass', String(amount))
    import('../bankbook/bankbook-scene')
      .then(({ createBankbookScene }) => {
        if (cancelled) return null
        const now = latest.current
        return createBankbookScene({
          host: hostElement,
          pointerTarget: artElement.closest('.credits-stage') ?? artElement,
          motion: now.motion,
          content: { nickname: now.name, balance: now.total },
          reducedMotion: now.reduced,
          startedAt,
          logos: { white: capsuleLogo.horizontal.white, color: capsuleLogo.horizontal.color },
          onGlass: setGlass,
          onContextFailure: () => setMode('fallback'),
          onFirstFrame: () => { if (!cancelled) setMode('webgl') },
        })
      })
      .then((created) => {
        if (!created) return
        if (cancelled) {
          created.dispose()
          return
        }
        scene.current = created
        // Values that changed while it loaded.
        created.setContent({ nickname: latest.current.name, balance: latest.current.total })
        created.setOpen(latest.current.open)
        updateRunning()
        exposeScene?.(created)
      })
      .catch(() => {
        if (!cancelled) setMode('fallback')
      })
    return () => {
      cancelled = true
      observer.disconnect()
      document.removeEventListener('visibilitychange', updateRunning)
      exposeScene?.(null)
      scene.current?.dispose()
      scene.current = null
    }
  }, [failed, startedAt])

  useEffect(() => {
    scene.current?.setContent({ nickname: name, balance: total })
  }, [name, total])

  useEffect(() => {
    scene.current?.setReducedMotion(reduced)
  }, [reduced])

  useEffect(() => {
    scene.current?.setOpen(open)
  }, [open])

  return (
    <div
      ref={art}
      className="credit-hero-art credit-bankbook"
      data-render={mode}
      data-open={open || undefined}
      style={{ '--bankbook-blur': `${motion.glass.blurPx}px` } as CSSProperties}
    >
      <span className="credit-hero-glow" aria-hidden="true" />
      <svg className="credit-hero-orbits" aria-hidden="true" viewBox="0 0 400 240" preserveAspectRatio="none">
        <ellipse className="credit-hero-orbit credit-hero-orbit--a" cx="200" cy="120" rx="190" ry="62" />
        <ellipse className="credit-hero-orbit credit-hero-orbit--b" cx="200" cy="120" rx="150" ry="44" />
      </svg>
      <div ref={host} className="credit-bankbook-3d" aria-hidden="true" />
      {failed && <BankbookStatic nickname={name} balance={total} open={open} />}
      <span ref={glass} className="credit-bankbook-glass" aria-hidden="true" />
      <button
        type="button"
        className="credit-bankbook-hit"
        aria-label={open ? '크레딧 통장 접기' : '크레딧 통장 펼치기'}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        onPointerEnter={() => scene.current?.setPeek(true)}
        onPointerLeave={() => scene.current?.setPeek(false)}
        onFocus={() => scene.current?.setPeek(true)}
        onBlur={() => scene.current?.setPeek(false)}
      />
    </div>
  )
}

/**
 * The bankbook drawn in CSS: closed, the cover with the lockup over the page; open, the inside of the cover leaning
 * up behind the page with its writing.
 */
function BankbookStatic({ nickname, balance, open }: { nickname: string; balance: number; open: boolean }) {
  const owner = nickname.trim()
  return (
    <div className="bankbook-static" data-open={open || undefined} aria-hidden="true">
      <div className="bankbook-static-book">
        <div className="bankbook-static-cover">
          <div className="bankbook-static-cover-front">
            <img src={capsuleLogo.horizontal.white} alt="" draggable={false} />
            <span>크레딧 통장</span>
          </div>
          <div className="bankbook-static-cover-inside" />
        </div>
        <div className="bankbook-static-page">
          <div className="bankbook-static-head">
            <img src={capsuleLogo.horizontal.color} alt="" draggable={false} />
            <span>크레딧 통장</span>
          </div>
          <p className="bankbook-static-label">이름</p>
          <p className="bankbook-static-name">
            {owner}
            {owner && <span> 님</span>}
          </p>
          <p className="bankbook-static-label">보유 크레딧</p>
          <p className="bankbook-static-balance">
            {number(balance)}
            <span>크레딧</span>
          </p>
        </div>
      </div>
    </div>
  )
}
