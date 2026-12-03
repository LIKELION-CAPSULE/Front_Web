import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { advanceIntro, FAST_SPEED, INTRO_START, introKeyCounts, WORLD_INTRO_COPY, type IntroState, type WorldIntro } from '@/features/mates/world-intro'
import { useReducedMotion } from '@/shared/lib/use-reduced-motion'
import './world-intro.css'

/** The black screen's fade to the call once the narration has stayed (ms, at 1×). */
const FADE_MS = 900
/** How far back a paragraph is (0 = the one typing) → how bright it stays. */
const PARAGRAPH_DIM = [1, 0.5, 0.28, 0.14]

/**
 * 세계관 도입 나레이션 (PM 기획 2026-12-03): a black screen over the call where the scene's narration types in paragraph by
 * paragraph, the earlier ones drifting slowly up and dimming like an ending credit; it stays a moment after the last one
 * and fades to the call (`onDone`). Silent. Holding the space bar plays it at 2× while held (not while typing in a field);
 * nothing else skips it. Under reduced motion each paragraph fades in whole instead of typing, and nothing drifts.
 *
 * The timeline is world-intro.ts `advanceIntro` (pure), stepped by animation frames. `data-speed` / `data-paragraph` /
 * `data-shown` on the root say where it is (the visual logs read them). The page keeps the call behind it inert and holds
 * her first words, the chat input and 미니 모드 until `onDone` (ConnectionPage).
 */
export function WorldIntroNarration({ intro, onDone }: { intro: WorldIntro; onDone: () => void }) {
  const reduced = useReducedMotion()
  const [state, setState] = useState<IntroState>(INTRO_START)
  const [fast, setFast] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const fastRef = useRef(false)
  const doneRef = useRef(onDone)
  useEffect(() => { doneRef.current = onDone })

  // Space held → 2×, released (or the window left) → 1×. Not while typing in a field. Captured on the window, so the
  // call's 「누르고 말하기」 (Space) never hears it while the narration is on.
  useEffect(() => {
    const set = (value: boolean) => { fastRef.current = value; setFast(value) }
    const down = (event: KeyboardEvent) => {
      if (event.code !== 'Space' && event.key !== ' ') return
      if (!introKeyCounts(event.target)) return
      event.preventDefault()
      event.stopPropagation()
      if (!fastRef.current) set(true)
    }
    const up = (event: KeyboardEvent) => {
      if (event.code !== 'Space' && event.key !== ' ') return
      if (introKeyCounts(event.target)) { event.preventDefault(); event.stopPropagation() }
      set(false)
    }
    const release = () => set(false)
    window.addEventListener('keydown', down, true)
    window.addEventListener('keyup', up, true)
    window.addEventListener('blur', release)
    return () => {
      window.removeEventListener('keydown', down, true)
      window.removeEventListener('keyup', up, true)
      window.removeEventListener('blur', release)
    }
  }, [])

  // The timeline, frame by frame (a hidden tab's long gap counts as at most a quarter second: nothing runs away unseen).
  useEffect(() => {
    if (state.phase === 'done') return
    let frame = 0
    let last = performance.now()
    const tick = (now: number) => {
      const elapsed = Math.min(250, now - last)
      last = now
      setState(previous => advanceIntro(previous, intro, elapsed, { fast: fastRef.current, reduced }))
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [intro, reduced, state.phase])

  // Over: the screen fades to the call (faster while Space is held), then the page takes over.
  useEffect(() => {
    if (state.phase !== 'done') return
    const node = root.current
    const duration = reduced ? 200 : FADE_MS / (fastRef.current ? FAST_SPEED : 1)
    const frame = requestAnimationFrame(() => setLeaving(true))
    const timer = window.setTimeout(() => doneRef.current(), duration)
    node?.style.setProperty('--intro-fade', `${duration}ms`)
    return () => { cancelAnimationFrame(frame); window.clearTimeout(timer) }
  }, [state.phase, reduced])

  // A new paragraph: the ones above make room by drifting up slowly (FLIP: the list jumps, then eases back from where
  // it was). The new one's full height is laid out from its first letter, so this happens once per paragraph.
  const heightBefore = useRef(0)
  useLayoutEffect(() => {
    const node = list.current
    if (!node) return
    const height = node.offsetHeight
    const delta = height - heightBefore.current
    heightBefore.current = height
    if (state.paragraph === 0 || delta <= 0 || reduced || typeof node.animate !== 'function') return
    node.animate([{ transform: `translateY(${delta}px)` }, { transform: 'translateY(0)' }], {
      duration: 1800 / (fastRef.current ? FAST_SPEED : 1),
      easing: 'cubic-bezier(0.25, 0.6, 0.2, 1)',
    })
  }, [state.paragraph, reduced])

  // Focus on the screen, so a screen reader starts on the narration and no key reaches the call behind it.
  useEffect(() => { root.current?.focus({ preventScroll: true }) }, [])

  const speed = fast ? FAST_SPEED : 1
  return (
    <div
      ref={root}
      className="world-intro"
      role="region"
      aria-label={WORLD_INTRO_COPY.label}
      tabIndex={-1}
      data-leaving={leaving || undefined}
      data-reduced={reduced || undefined}
      data-speed={speed}
      data-phase={state.phase}
      data-paragraph={state.paragraph}
      data-shown={state.shown}
    >
      {/* Read once, whole, by a screen reader; the typing itself is not read letter by letter. */}
      <div className="sr-only">{intro.paragraphs.map((text, index) => <p key={index}>{text}</p>)}</div>
      <div className="world-intro-frame" aria-hidden="true">
        <div ref={list} className="world-intro-list">
          {intro.paragraphs.slice(0, state.paragraph + 1).map((text, index) => {
            const back = state.paragraph - index
            const chars = Array.from(text)
            const shown = index < state.paragraph ? chars.length : state.shown
            return (
              <p key={index} className="world-intro-paragraph" style={{ opacity: PARAGRAPH_DIM[back] ?? 0 }} data-current={back === 0 || undefined}>
                {reduced ? text : (
                  <>
                    {chars.slice(0, shown).join('')}
                    {/* The rest keeps the paragraph's full height from its first letter, unseen. */}
                    <span className="world-intro-rest">{chars.slice(shown).join('')}</span>
                  </>
                )}
              </p>
            )
          })}
        </div>
      </div>
      <p className="world-intro-hint" data-fast={fast || undefined}>
        {fast ? <>{WORLD_INTRO_COPY.fast} <span className="world-intro-speed">×{FAST_SPEED}</span></> : WORLD_INTRO_COPY.hint}
      </p>
    </div>
  )
}
