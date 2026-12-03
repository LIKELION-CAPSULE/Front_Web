import { Suspense, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent } from 'react'
import { Outlet, useLocation } from 'react-router'
import { useWindupString } from 'windups'
import { LegalDocumentBody } from '@/features/auth/components/LegalDocumentBody'
import { legalDocumentTitle } from '@/features/auth/data/legal-documents'
import type { MateReactionState } from '@/features/auth/login-backgrounds/desktop/desktop-config'
import {
  DesktopShellContext,
  type DesktopShellContextValue,
  type DesktopShellWindowConfig,
} from '@/features/auth/login-backgrounds/desktop/desktop-shell-context'
import { createLoginMateSource, loginMateWithServer } from '@/features/auth/login-backgrounds/desktop/login-mate-source'
import { getLoginMates } from '@/features/backend/server-api'
import { BackendContext } from '@/features/backend/backend-context'
import { api } from '@/shared/api/client'
import { REACTION_PRIORITY, getDefaultLineForState } from '@/features/auth/login-backgrounds/desktop/mate-reactions'
import { Dialog } from '@/shared/ui/Dialog'
import { Icon } from '@/shared/ui/Icon'
import { StageDialogueBox } from '@/features/mates/components/StageDialogueBox'
import { PixelRoofStrip } from '@/shared/ui/pixel/PixelFrame'
import { speechPace } from '@/features/session/speech-pace'
import { Brand } from '@/shared/ui/Brand'
import { ScrollMoreHint } from '@/shared/ui/ScrollMoreHint'
import { chaerinArtwork } from '@/features/mates/artwork'
import DozeMateStage from './doze/DozeMateStage'
import { TAP_BURST, type DozePhase } from './doze/doze-motion'
import { LOGIN_DOCK } from './doze/doze-view'
import { loginSurface } from './login-surface'
import '@/features/auth/login-backgrounds/desktop/desktop.css'
import './login-variants.css'

type ReactionOptions = Parameters<DesktopShellContextValue['triggerReaction']>[1]

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  )
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!mq) return
    const onChange = () => setReduced(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return reduced
}

/**
 * Mate reactions on the login screen: greet, field focus, error, success. Same lines as the desktop login.
 * The mate only reacts once she is awake (the stage reports it through `onAwakeChange`): before that, reactions are
 * dropped (not queued), so nothing is said or announced while she is dozing or still waking up.
 */
function useMateReactions() {
  const [state, setState] = useState<MateReactionState>('idle')
  const [nonce, setNonce] = useState(0)
  /**
   * Current line; `id` changes per line so the same text said again types out again. It stays in the dialogue box until
   * the next line (the box is always there now), and goes when she dozes off again. `from`: the reaction that said it —
   * a field's line (「안 볼게~」 for the password) goes as soon as that field loses focus or the form changes.
   */
  const [speech, setSpeech] = useState<{ id: number; text: string; from: MateReactionState } | null>(null)
  const speechId = useRef(0)
  const stateRef = useRef<MateReactionState>('idle')
  const revertTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const focusKind = useRef<'none' | 'email' | 'password'>('none')
  /** Read synchronously by `apply`, so a reaction fired right after the phase change sees the new value. */
  const awakeRef = useRef(false)
  const [awake, setAwakeState] = useState(false)

  const apply = useCallback((next: MateReactionState, options?: ReactionOptions) => {
    // Asleep: drop the reaction entirely (no line, no expression state). Keeping `state` at idle also means a field
    // focused before waking cannot outrank the greeting; `focusKind` is still tracked so the revert lands correctly.
    if (!awakeRef.current) return
    if (!options?.force && REACTION_PRIORITY[next] < REACTION_PRIORITY[stateRef.current]) return
    clearTimeout(revertTimer.current)
    stateRef.current = next
    setState(next)
    setNonce((n) => n + 1)
    const line = options?.line !== undefined ? options.line : getDefaultLineForState(next)
    if (line) setSpeech({ id: ++speechId.current, text: line, from: next })
    if (options?.revertAfterMs) {
      revertTimer.current = setTimeout(() => {
        const fallback: MateReactionState =
          focusKind.current === 'password' ? 'passwordFocus' : focusKind.current === 'email' ? 'emailFocus' : 'idle'
        stateRef.current = fallback
        setState(fallback)
      }, options.revertAfterMs)
    }
  }, [])

  /** Follows the wake-up phase. Going back to sleep (replay) clears the current line and any pending revert. */
  const setAwake = useCallback((next: boolean) => {
    if (awakeRef.current === next) return
    awakeRef.current = next
    setAwakeState(next)
    if (!next) {
      clearTimeout(revertTimer.current)
      stateRef.current = 'idle'
      setState('idle')
      setNonce((n) => n + 1)
      setSpeech(null)
    }
  }, [])

  const onFocusIn = useCallback(
    (event: FocusEvent<HTMLElement>) => {
      const target = event.target
      if (!(target instanceof HTMLInputElement)) return
      const isPassword = target.type === 'password' || ['password', 'confirmPassword', 'newPassword'].includes(target.name)
      if (isPassword) {
        focusKind.current = 'password'
        apply('passwordFocus', { force: stateRef.current !== 'success' })
      } else if (target.type === 'email' || target.name === 'email') {
        focusKind.current = 'email'
        apply('emailFocus')
      }
    },
    [apply],
  )

  /**
   * A field's reaction ends (its field lost focus, or the form changed under it): back to idle, and its line leaves the
   * box (the box shows the quiet 「…」). Other lines (greeting, error, …) are left alone.
   */
  const endFieldReaction = useCallback(() => {
    focusKind.current = 'none'
    if (stateRef.current === 'passwordFocus' || stateRef.current === 'emailFocus') {
      stateRef.current = 'idle'
      setState('idle')
    }
    setSpeech((current) => (current && (current.from === 'passwordFocus' || current.from === 'emailFocus') ? null : current))
  }, [])

  // Moving to another field ends this one's reaction too; the next field's focus starts its own right after.
  const onFocusOut = useCallback(() => endFieldReaction(), [endFieldReaction])

  useEffect(() => {
    const onSuccess = () => apply('success', { force: true, revertAfterMs: 1200 })
    window.addEventListener('capsule-desktop:login-success', onSuccess)
    return () => {
      clearTimeout(revertTimer.current)
      window.removeEventListener('capsule-desktop:login-success', onSuccess)
    }
  }, [apply])

  return { state, nonce, speech: awake ? speech : null, apply, setAwake, onFocusIn, onFocusOut, endFieldReaction }
}


/** Clear space the roof capsule keeps from the name tag, px: closer than this, the capsule is hidden. */
const ROOF_CAPSULE_CLEARANCE = 8

/** The service introduction (landing page). */
const LANDING_URL = 'https://landing.capsule.ai.kr'
/**
 * The service in one line, under the logo (no study wording: 2026-12-03 user decision): 「화면 너머, 나만의 AI 메이트」,
 * set as a two-line headline on wide screens and one line on a phone.
 */
const SERVICE_LINE_HEAD = '화면 너머,'
const SERVICE_LINE_TAIL = '나만의 AI 메이트'

/** Her line typed out at the speech pace; the whole line reserves the box's size first (call-dialogue.css). */
function TypedLine({ text, reducedMotion }: { text: string; reducedMotion: boolean }) {
  const [typed] = useWindupString(text, { pace: speechPace, skipped: reducedMotion })
  return (
    <>
      <span className="call-dialogue-measure" aria-hidden="true">{text}</span>
      <span className="call-dialogue-typed" aria-hidden="true">{typed}</span>
    </>
  )
}

/**
 * `/login` layout (2026-12-03 user decision, concept b 「세계관 장면 + 대사창」): the whole screen is her night room —
 * the dozing mate behind her laptop (doze/), the desk running to both edges — with the call screen's dialogue box
 * (StageDialogueBox) along the bottom. The box says what she says on the left (quiet 「…」 until she is awake: the
 * bubble beside her in the scene says how to wake her) and holds the sign-in (카카오 로그인, 이메일 로그인 | 회원가입) on
 * the right. The email forms open in a panel at the right in the same frame (stepped corners, roof, tone); the panel,
 * the scene sliding left and the box narrowing are one transition (login-variants.css `--login-move`), so her face and
 * her reaction to the password field stay in view. Below 960px the logo line, the scene (the height the box leaves),
 * the box and the forms stack.
 *
 * The page under the layout (<Outlet />) is rendered once, in one place (`.login-auth`); only CSS moves it between the
 * box and the panel, so switching screens never remounts it.
 */
export default function LoginVariantLayout() {
  // The legal modal's title uses the server's term names (a consent screen's own list first).
  const backendTerms = useContext(BackendContext)?.terms
  const location = useLocation()
  const surface = loginSurface(location.pathname, location.search)
  const reducedMotion = usePrefersReducedMotion()
  const canRenderMate = !reducedMotion
  const [mate, setMate] = useState(() => createLoginMateSource().selectMate())
  // API 48 (public): 채린's server model and card image. Applied only when it changes something, so the stage keeps its
  // renderer (and the warm hand-off key) when 48 sends the model it already has; a failure keeps the default.
  useEffect(() => {
    let alive = true
    void getLoginMates(api).then(
      (response) => {
        if (!alive) return
        setMate((current) => {
          const next = loginMateWithServer(current, response)
          const same = next.portraitImage === current.portraitImage && JSON.stringify(next.v2Model ?? null) === JSON.stringify(current.v2Model ?? null)
          return same ? current : next
        })
      },
      () => { /* The default (bundled stills, the local model in development) stays. */ },
    )
    return () => { alive = false }
  }, [])
  const [config, setConfig] = useState<DesktopShellWindowConfig | null>(null)
  const reactions = useMateReactions()
  const { apply, setAwake, endFieldReaction } = reactions
  /** Her phase and keyboard hint, from the stage: the box narrates them until she is awake. */
  const [doze, setDoze] = useState<{ phase: DozePhase; keyboardHint: boolean; wakeMs: number }>({ phase: 'dozing', keyboardHint: false, wakeMs: 0 })
  /** Awake once the stage says so (the greeting follows); `immediate` skips the status dot's fade. */
  const [status, setStatus] = useState<{ awake: boolean; immediate: boolean }>({ awake: false, immediate: true })
  const handleAwakeChange = useCallback(
    (awake: boolean, immediate: boolean) => {
      setAwake(awake)
      setStatus({ awake, immediate })
    },
    [setAwake],
  )
  const handleGreet = useCallback((line: string) => apply('greet', { line, revertAfterMs: 4600 }), [apply])
  const handleTapBurst = useCallback(() => apply('tapBurst', { revertAfterMs: TAP_BURST.holdMs }), [apply])

  const hasError = config?.hasErrorNotification ?? false
  useEffect(() => {
    if (hasError) apply('error', { force: true, revertAfterMs: 2400 })
  }, [hasError, apply])

  const shell = useMemo<DesktopShellContextValue>(
    () => ({ setWindowConfig: setConfig, triggerReaction: apply }),
    [apply],
  )

  const legal = config?.legalDocument ?? null
  const formRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    formRef.current?.scrollTo({ top: 0 })
    // A new form (로그인 → 회원가입 …): the focused field went with the old one, without a blur.
    endFieldReaction()
  }, [config?.scrollResetKey, endFieldReaction])

  // Status on her name tag: 「● 자는 중」 (a calm dot, not red: that read as an error) until she is awake, then
  // 「● 깨어 있음」 in green; always with the words, so colour never carries it alone. While she wakes it flickers two or
  // three times, once (login-variants.css), then the two labels cross-fade; it never blinks on its own otherwise.
  const statusState = status.awake ? 'awake' : doze.phase === 'waking' ? 'waking' : 'asleep'
  const speech = reactions.speech
  /** No line: the box stays quiet (「…」). Before she is awake the scene's own bubble beside her says how to wake her. */
  const quiet = !status.awake || !speech

  // The roof's pixel capsule stays in the middle of the roof (as everywhere else); where the name tag reaches it (a
  // phone, a narrow box beside the form panel) it fades out. Judged again on every resize, the panel's move included.
  const dockRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const dock = dockRef.current
    if (!dock) return
    const update = () => {
      const capsule = dock.querySelector<HTMLElement>('.login-dock-box .px-roof-strip > .px-image')
      const tag = dock.querySelector<HTMLElement>('.login-dock-box .call-dialogue-name')
      if (!capsule || !tag) return
      // Screen px → CSS px (the wide-window zoom) for the clearance.
      const c = capsule.getBoundingClientRect()
      const t = tag.getBoundingClientRect()
      const scale = capsule.offsetWidth > 0 ? c.width / capsule.offsetWidth : 1
      const gap = ROOF_CAPSULE_CLEARANCE * scale
      const clash = c.left < t.right + gap && c.right > t.left - gap && c.top < t.bottom + gap && c.bottom > t.top - gap
      dock.toggleAttribute('data-roof-capsule-hidden', clash)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(dock)
    const tag = dock.querySelector('.call-dialogue-name')
    if (tag) observer.observe(tag)
    const box = dock.querySelector('.call-dialogue')
    if (box) observer.observe(box)
    return () => observer.disconnect()
  }, [surface])

  return (
    <DesktopShellContext value={shell}>
      <div
        className="login-variant-root"
        data-surface={surface}
        data-reduced-motion={reducedMotion || undefined}
        style={
          {
            '--login-dock-bottom': `${LOGIN_DOCK.bottom}px`,
            '--login-dock-height': `${LOGIN_DOCK.height}px`,
          } as CSSProperties
        }
      >
        {/* Top left: the logo, the service as a headline and the service introduction under it (2026-12-03 feedback: no
            glass box; large type on a faint shade of the scene). First in the DOM, so her button (the stage, next) comes
            right before the sign-in: Shift+Tab from the heading reaches her. */}
        <header className="login-scene-top">
          {/* The app header's purple lockup (SiteHeader's Brand, same asset). */}
          <Brand className="login-scene-logo" />
          {/* On the first screen this is also the page heading, which screen readers get from the sign-in's own <h1>
              (LoginPage, same words): hidden from them here so it is not read twice. */}
          <p className="login-scene-tagline" aria-hidden={surface === 'dialogue' || undefined}>
            {SERVICE_LINE_HEAD}
            <br className="login-scene-break" />
            <span className="login-scene-gap"> </span>
            {SERVICE_LINE_TAIL}
          </p>
          {/* 「서비스 소개」 (the landing page, a new tab), quiet, on every login screen (2026-11-29 user decision). A small
              link of its own under the headline (top right on a phone), so the screen's top right stays free for the
              form panel. */}
          <a className="login-variant-service-link" href={LANDING_URL} target="_blank" rel="noopener noreferrer">
            서비스 소개
            <Icon name="arrow" size={12} className="-rotate-45" aria-hidden="true" />
            <span className="sr-only"> (새 탭)</span>
          </a>
        </header>

        <div className="login-variant-bg">
          <img src={chaerinArtwork.callBackground.landscape} alt="" aria-hidden="true" className="login-variant-bg-media login-variant-room" draggable={false} />
        </div>
        {/* Her desk and her. Wide: the whole screen. Narrow: the height the dialogue box leaves (login-variants.css). */}
        <div className="login-stage-slot">
          <DozeMateStage
            mate={mate}
            allowLive2D={canRenderMate}
            reducedMotion={reducedMotion}
            reactionState={reactions.state}
            reactionNonce={reactions.nonce}
            onGreet={handleGreet}
            onTapBurst={handleTapBurst}
            onAwakeChange={handleAwakeChange}
            onDozeStatus={setDoze}
          />
          <div className="login-variant-scrim" />
        </div>

        {/* The form panel's frame (wide screens): the dialogue box's stepped corners, roof and tone. Its own element, so it
            slides and fades in and out with the scene (the form inside appears and leaves with the address). */}
        <div className="login-panel-frame" aria-hidden="true">
          <PixelRoofStrip />
        </div>

        {/* The dialogue box and the sign-in. On the first screen the box's frame spans both (login-variants.css); on a
            form screen the sign-in leaves for the panel and the box keeps her line. */}
        <div ref={dockRef} className="login-dock">
          <StageDialogueBox
            name={mate.name}
            passive
            className="login-dock-box"
            data-calm="true"
            data-quiet={quiet ? 'true' : undefined}
            nameExtras={
              <>
                <span className="call-dialogue-sep" aria-hidden="true" />
                <span
                  className="login-dock-status"
                  data-state={statusState}
                  data-awake={status.awake ? 'true' : 'false'}
                  data-immediate={status.immediate || reducedMotion ? 'true' : undefined}
                  // The flicker ends as she wakes: its delay is the wake-up's length minus its own (login-variants.css).
                  style={{ '--login-wake-ms': `${doze.wakeMs}ms` } as CSSProperties}
                >
                  <i className="login-dock-status-dot" aria-hidden="true" />
                  {/* Both labels share one cell (cross-fade); only the current one is in the accessibility tree. */}
                  <span className="login-dock-status-labels">
                    <span className="login-dock-status-label" data-label="asleep" aria-hidden={status.awake || undefined}>
                      자는 중
                    </span>
                    <span className="login-dock-status-label" data-label="awake" aria-hidden={!status.awake || undefined}>
                      깨어 있음
                    </span>
                  </span>
                </span>
                {/* Required disclosure (AI 기본법), next to her name from the first screen. */}
                <span className="login-ai-badge">AI 캐릭터</span>
              </>
            }
          >
            {/* Screen readers get her line from the live region below and the wake-up from her own button. */}
            {quiet ? (
              <span className="login-dock-quiet" aria-hidden="true">…</span>
            ) : speech ? (
              <TypedLine key={speech.id} text={speech.text} reducedMotion={reducedMotion} />
            ) : null}
          </StageDialogueBox>

          <main id="main-content" tabIndex={-1} className="login-auth focus:outline-none">
            <section
              className="login-variant-panel"
              aria-label={config?.windowTitle.replace(/^CAPSULE — /, '') ?? '로그인'}
              onFocusCapture={reactions.onFocusIn}
              onBlurCapture={reactions.onFocusOut}
            >
              {/* The same frame for the panel when the page stacks (narrow screens). */}
              <span className="login-panel-bg" aria-hidden="true"><PixelRoofStrip /></span>
              <div ref={formRef} className="login-variant-panel-scroll">
                <div className="desktop-login-form-host">
                  <Suspense fallback={null}>
                    <Outlet />
                  </Suspense>
                </div>
              </div>
              {/* A long form (회원가입: terms and the button below the fields) says there is more (UX review 1-4). */}
              {surface === 'panel' && <ScrollMoreHint target={formRef} />}
            </section>
          </main>
        </div>

        {/* Screen readers get the whole line once here; the typed text in the box is aria-hidden. The line stays in the
            box until the next one, so each line gets its own node: the same words said again are announced again. */}
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {speech && <span key={speech.id}>{`${mate.name}: ${speech.text}`}</span>}
        </div>

        <Dialog
          open={legal !== null}
          onClose={() => config?.onCloseLegal()}
          title={legal ? legalDocumentTitle(legal, config?.legalTerms ?? backendTerms) : ''}
          // Wider than the 512px Dialog default for long legal text; small screens still fill the width.
          className="login-variant-legal-dialog max-w-3xl"
        >
          {legal && <LegalDocumentBody document={legal} terms={config?.legalTerms} />}
        </Dialog>
      </div>
    </DesktopShellContext>
  )
}
