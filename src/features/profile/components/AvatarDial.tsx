import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import type { AvatarItem, ModelInfo } from '@/shared/api/types'
import { useReducedMotion } from '@/shared/lib/use-reduced-motion'
import { AvatarModelPreview } from './AvatarModelPreview'
import { AvatarArcRail } from './AvatarArcRail'
import { Icon } from '@/shared/ui/Icon'
import { canPrefetchModels, cancelModelPrefetch, markModelFetched, pauseModelPrefetch, prefetchModels, prefetchTargets, resumeModelPrefetch, whenIdle } from '@/features/live2d/model-prefetch'
import { avatarPoster, preloadAvatarPosters, type AvatarPoster } from '../avatar-posters'
import {
  AVATAR_LEAVE_MS,
  AVATAR_POSTER_WAIT_MS,
  AVATAR_STILL_FALLBACK_MS,
  AVATAR_WAIT_PULSE_MS,
  awaitingModel,
  choosePreview,
  currentMounted,
  emptyPreview,
  mountedPreviews,
  previewFailed,
  previewReleased,
  previewShown,
  type PreviewView,
} from '../avatar-preview-state'
import './avatar-dial.css'

/** Shown wherever the Live2D sample avatars can be picked (Live2D free material license, attribution duty). */
/** No avatar to choose (an empty `GET /avatars`): the server gives the default avatar. */
const EMPTY_AVATARS = '선택할 수 있는 아바타가 없어요. 기본 아바타로 시작해요.'
/** While `GET /avatars` is on its way (read by screen readers only; the rail keeps its empty place). */
const LOADING_AVATARS = '고를 수 있는 아바타를 불러오고 있어요.'

export const LIVE2D_CREDIT = '본 서비스의 아바타 캐릭터에는 주식회사 Live2D의 저작물이 이용되었습니다.'

type PreviewEntry = { key: string; model: ModelInfo; name: string }

/** The arc's how-to hint is shown once per browser (UX review 1-3): after this key is set it never comes back. */
const RAIL_HINT_KEY = 'capsule-avatar-rail-hint:v1'
const RAIL_HINT_DELAY_MS = 700
const RAIL_HINT_MS = 7000
function railHintSeen() {
  try { return localStorage.getItem(RAIL_HINT_KEY) === '1' } catch { return true }
}
function markRailHintSeen() {
  try { localStorage.setItem(RAIL_HINT_KEY, '1') } catch { /* Shown again next time; harmless. */ }
}


const wrap = (index: number, count: number) => count ? ((index % count) + count) % count : 0

function AvatarPortrait({ avatar, fallback, className = 'avatar-picker-image' }: { avatar?: AvatarItem; fallback: ReactNode; className?: string }) {
  const [failedSource, setFailedSource] = useState<string | null>(null)
  return avatar?.thumbnailUrl && failedSource !== avatar.thumbnailUrl
    ? <img src={avatar.thumbnailUrl} alt="" className={className} draggable={false} onError={() => setFailedSource(avatar.thumbnailUrl!)} />
    : fallback
}

/**
 * The stage's still: the avatar's poster (its model's start frame on the whole stage, avatar-posters.ts) when there is
 * one, else its thumbnail where it was cut from the stage (or the fallback). The poster shows only once it is fully
 * loaded (never drawn half-way down on a slow link); one that fails to load falls back too. `onDone`: loaded or failed.
 */
function StageStill({ avatar, poster, fallback, onDone }: { avatar?: AvatarItem; poster: AvatarPoster | null; fallback: ReactNode; onDone?: (key: string) => void }) {
  const [failedPoster, setFailedPoster] = useState<string | null>(null)
  const [loadedPoster, setLoadedPoster] = useState<string | null>(null)
  if (!poster || failedPoster === poster.key) return <AvatarPortrait avatar={avatar} fallback={<div className="avatar-picker-fallback">{fallback}</div>} />
  const loaded = () => { setLoadedPoster(poster.key); onDone?.(poster.key) }
  return <img src={poster.src} srcSet={poster.srcSet} alt="" className="avatar-picker-poster" draggable={false} fetchPriority="high"
    data-loaded={loadedPoster === poster.key || undefined}
    // Already in the cache: complete before React could listen.
    ref={node => { if (node?.complete && node.naturalWidth > 0 && loadedPoster !== poster.key) loaded() }}
    onLoad={loaded} onError={() => { setFailedPoster(poster.key); onDone?.(poster.key) }} />
}

/**
 * Picks the user's avatar: a large preview (the chosen avatar as a moving Live2D model on a soft violet halo, fading
 * into the page at the waist), its name, an optional greeting, and a row of round stills whose centre is the choice.
 * Shared by onboarding step 1 and the account settings profile tab.
 *
 * - Only the chosen avatar loads Live2D; the row is still images. Two avatars are never on the stage together: the
 *   previous model fades out quickly and is released, then the chosen avatar's still shows at once in the model's place
 *   (where its thumbnail was cut from this stage: same face size and place) while the model loads (the light pulses
 *   softly after 0.6 s), and the model fades in over it — opacity only, nothing moves — before the still goes (user
 *   decision 2026-11-29, replacing 2026-11-26 「only the light」 and 2026-11-28 「what was shown is never swapped」;
 *   avatar-preview-state.ts). A model still not drawn after 10 s is given up and that avatar stays its still while the
 *   dialog is open; a failed model keeps its still with 「다시 시도」; reduced motion or no model shows the still only.
 *   The still is the avatar's poster when it has one (user decision 2026-12-01: the model's own start frame,
 *   pre-rendered on the whole stage, avatar-posters.ts): the model starts on that very frame, fades in over it in
 *   160 ms and only then moves, so nothing visibly changes. Without a poster, the thumbnail as above.
 *   Once the chosen model is on screen, the other choices' model files are prefetched while idle, nearest first, and
 *   paused while a chosen model loads (live2d/model-prefetch.ts); the posters are preloaded too.
 * - Arrow keys / Home / End on the row, a click on any still, or a horizontal swipe on the preview or the row.
 * - Reduced motion: the row and the preview switch instantly, and the preview is the still image (no live model)
 *   whenever one exists.
 * - The model itself is never recoloured, filtered or reshaped (license); only the light behind it and the fade at
 *   the bottom edge belong to the stage.
 */
export function AvatarDial({ avatars, value, onChange, disabled = false, size = 'large', layout = 'row', previewActive = true, fallback, greeting, railHint = false, pageKeys = false, loading = false }: {
  avatars: readonly AvatarItem[]
  value?: number
  onChange: (id: number) => void
  disabled?: boolean
  /** `large`: onboarding. `compact`: the account settings dialog. Same layout, smaller stage and row. */
  size?: 'large' | 'compact'
  /**
   * `row`: the stage with a row of stills under it (account settings). `arc`: onboarding's big stage with the stills on
   * a vertical arc at the left edge of the screen (AvatarArcRail), the name and greeting over the stage's faded foot.
   */
  layout?: 'row' | 'arc'
  /** False keeps the still image (e.g. the dialog tab is hidden). */
  previewActive?: boolean
  fallback: ReactNode
  /** A short line under the avatar's name (onboarding greets the nickname being typed). */
  greeting?: ReactNode
  /**
   * `arc` only: once per browser, a short hint beside the choice on how to turn the arc (wheel, drag, ↑ ↓), gone after
   * a few seconds or at the first change (onboarding, where the arc is met first).
   */
  railHint?: boolean
  /**
   * `arc` only: ↑ ↓ choose from anywhere on the page, not only once a still has the focus (onboarding's hint says so;
   * the account settings dialog has no such hint and keeps the keys on the radios). See avatar-page-keys.ts.
   */
  pageKeys?: boolean
  /**
   * The choices are still being read (account settings opens before `GET /avatars` answers): the name is a placeholder
   * and an empty list is not called empty yet (no 「선택할 수 있는 아바타가 없어요」 that turns into the list).
   */
  loading?: boolean
}) {
  const reduced = useReducedMotion()
  const choices = avatars.filter((avatar): avatar is AvatarItem & { id: number } => typeof avatar.id === 'number')
  const found = choices.findIndex(avatar => avatar.id === value)
  const selectedIndex = Math.max(0, found)
  const selected = choices[selectedIndex]
  const model = selected?.model
  const previewKey = JSON.stringify([selected?.id, model?.modelJsonUrl, model?.scale, model?.offsetX, model?.offsetY])
  const poster = avatarPoster(model)
  // A model too slow to come (AVATAR_STILL_FALLBACK_MS) is given up for this opening: that avatar stays its still (the
  // model would only fade in much later, out of the blue).
  const [stillKeys, setStillKeys] = useState<ReadonlySet<string>>(() => new Set())
  const live = Boolean(model?.modelJsonUrl) && previewActive && !(reduced && (poster || selected?.thumbnailUrl)) && !stillKeys.has(previewKey)
  const current: PreviewEntry | null = live && model ? { key: previewKey, model, name: selected?.name || '아바타' } : null
  // The previous model fades out and is released before the chosen one mounts and its still stands in
  // (avatar-preview-state.ts). Never two avatars visible; at most two models exist at once.
  const [view, setView] = useState<PreviewView<PreviewEntry>>(() => emptyPreview(current))
  const [failedPreview, setFailedPreview] = useState<{ key: string; generation: number; retry: () => void } | null>(null)
  const nextView = choosePreview(view, current, reduced)
  if (nextView !== view) {
    setView(nextView)
    if (failedPreview) setFailedPreview(null)
  }
  const previewGeneration = nextView.generation
  const currentFailed = current
    && nextView.leaving.length === 0
    && failedPreview?.key === current.key
    && failedPreview.generation === previewGeneration
    ? failedPreview
    : null
  // The chosen avatar's poster comes first: its model (and the neighbours' posters) wait until it is in, or
  // AVATAR_POSTER_WAIT_MS at most, so on a slow link the poster is not starved by the model's much larger files.
  const posterKey = poster?.key ?? null
  const [postersDone, setPostersDone] = useState<ReadonlySet<string>>(() => new Set())
  const [posterWaited, setPosterWaited] = useState<string | null>(null)
  const posterPending = posterKey !== null && !postersDone.has(posterKey) && posterWaited !== posterKey
  useEffect(() => {
    if (!posterPending || !posterKey) return
    const timer = setTimeout(() => setPosterWaited(posterKey), AVATAR_POSTER_WAIT_MS)
    return () => clearTimeout(timer)
  }, [posterPending, posterKey])
  const posterDone = useCallback((key: string) => setPostersDone(previous => previous.has(key) ? previous : new Set(previous).add(key)), [])
  const previews = mountedPreviews(nextView)
    .filter(({ leaving }) => leaving || !posterPending)
    .map(({ entry, leaving }) => ({ entry: !leaving && current && entry.key === current.key ? current : entry, leaving }))
  // Waiting for the chosen model: its still stands in (below), the light pulses softly after AVATAR_WAIT_PULSE_MS. Past
  // AVATAR_STILL_FALLBACK_MS the model is given up and the still is fixed (`stillKeys`).
  const waitingKey = current && awaitingModel(nextView) ? current.key : null
  const [pulseKey, setPulseKey] = useState<string | null>(null)
  useEffect(() => {
    if (!waitingKey) return
    const pulse = setTimeout(() => setPulseKey(waitingKey), AVATAR_WAIT_PULSE_MS)
    const still = setTimeout(() => setStillKeys(previous => new Set(previous).add(waitingKey)), AVATAR_STILL_FALLBACK_MS)
    return () => { clearTimeout(pulse); clearTimeout(still) }
  }, [waitingKey])
  const pulsing = Boolean(waitingKey) && pulseKey === waitingKey
  // The chosen avatar's still stands in for its model while it loads (user decision 2026-11-29, replacing 2026-11-26's
  // 「only the light」): placed where the thumbnail was cut from this stage, so the model fades in over it with the same
  // face size and place, and the still goes once the model is in. A failed model keeps the still.
  const standIn = Boolean(current) && currentMounted(nextView)
  const standInOut = Boolean(current) && nextView.settled === current?.key && !currentFailed
  const leavingKeys = nextView.leaving.map(entry => entry.key).join('|')
  useEffect(() => {
    if (!leavingKeys) return
    const keys = leavingKeys.split('|')
    const timer = setTimeout(() => setView(previous => keys.reduce((next, key) => previewReleased(next, key), previous)), AVATAR_LEAVE_MS)
    return () => clearTimeout(timer)
  }, [leavingKeys])
  // Once the chosen model is on screen, every other choice's model files are fetched while the browser is idle,
  // nearest first (only into the HTTP cache: no model, context or texture is created; live2d/model-prefetch.ts). While
  // a chosen model loads the queue waits (and drops a download of another model), so it never slows the one awaited.
  // Not under reduced motion (the stills are shown), on low-end devices or when saving data.
  const shownKey = current && nextView.settled === current.key ? current.key : null
  const modelUrls = choices.map(avatar => avatar.model?.modelJsonUrl ?? null)
  const prefetchOrder = prefetchTargets(modelUrls, selectedIndex, Math.ceil(choices.length / 2)).join('|')
  const shownUrl = shownKey ? current?.model.modelJsonUrl ?? null : null
  useEffect(() => {
    if (!shownKey || !prefetchOrder || reduced || !previewActive || !canPrefetchModels()) return
    return whenIdle(() => {
      if (shownUrl) markModelFetched(shownUrl)
      prefetchModels(prefetchOrder.split('|'))
      resumeModelPrefetch()
    })
  }, [shownKey, shownUrl, prefetchOrder, reduced, previewActive])
  const awaitedUrl = waitingKey ? current?.model.modelJsonUrl ?? null : null
  useEffect(() => {
    if (waitingKey) pauseModelPrefetch(awaitedUrl)
  }, [waitingKey, awaitedUrl])
  useEffect(() => () => cancelModelPrefetch(), [])
  // Posters: the neighbours' at once (a switch shows its poster without a wait), the rest once the chosen model is in.
  const posterKeys = choices.map(avatar => avatarPoster(avatar.model)?.key ?? '').join('|')
  const nearPosters = posterPending ? '' : prefetchTargets(posterKeys.split('|'), selectedIndex).join('|')
  const allPosters = shownKey || !live ? posterKeys : ''
  useEffect(() => {
    const keys = new Set([...nearPosters.split('|'), ...allPosters.split('|')].filter(Boolean))
    if (!keys.size) return
    return whenIdle(() => preloadAvatarPosters([...keys]))
  }, [nearPosters, allPosters])
  const hasLive2D = choices.some(avatar => avatar.model?.modelJsonUrl)
  const root = useRef<HTMLFieldSetElement>(null)
  const rail = useRef<HTMLDivElement>(null)
  const mainRef = useRef<HTMLDivElement>(null)
  const [arcSize, setArcSize] = useState<{ w: number; h: number } | null>(null)
  useEffect(() => {
    const node = mainRef.current
    if (layout !== 'arc' || !node || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const w = node.clientWidth
      const h = node.clientHeight
      if (w > 0 && h > 0) setArcSize(prev => prev && prev.w === w && prev.h === h ? prev : { w, h })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [layout])
  // Every choice in one row when the row is wide enough (the choice just grows); otherwise a carousel that slides the
  // choice to the centre.
  const [fits, setFits] = useState(true)
  useEffect(() => {
    const node = rail.current
    if (!node || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const slot = parseFloat(getComputedStyle(node).getPropertyValue('--slot')) || 80
      setFits(node.clientWidth >= choices.length * slot)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [choices.length])
  const gesture = useRef<{ id: number; x: number; y: number; dragging: boolean } | null>(null)
  const suppressClick = useRef(false)
  const hintId = useId()
  const nameId = useId()
  const selectedName = selected?.name || (choices.length ? `아바타 ${selectedIndex + 1}` : '기본 아바타')
  const radioName = useId()
  const hintable = railHint && layout === 'arc' && choices.length > 1 && !disabled
  const [hintShown, setHintShown] = useState(false)
  useEffect(() => {
    if (!hintable || railHintSeen()) return
    const show = setTimeout(() => { setHintShown(true); markRailHintSeen() }, RAIL_HINT_DELAY_MS)
    return () => clearTimeout(show)
  }, [hintable])
  useEffect(() => {
    if (!hintShown) return
    const hide = setTimeout(() => setHintShown(false), RAIL_HINT_MS)
    return () => clearTimeout(hide)
  }, [hintShown])

  function choose(index: number, focus = false) {
    if (disabled || !choices.length) return
    setHintShown(false)
    onChange(choices[wrap(index, choices.length)]!.id)
    if (focus) requestAnimationFrame(() => root.current?.querySelector<HTMLInputElement>('input:checked:not(:disabled)')?.focus({ preventScroll: true }))
  }
  function navigate(event: KeyboardEvent<HTMLInputElement>, index: number) {
    let next: number
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = index + 1
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = index - 1
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = choices.length - 1
    else return
    event.preventDefault()
    choose(next, true)
  }
  function startGesture(event: PointerEvent<HTMLDivElement>) {
    if (disabled || choices.length < 2 || !event.isPrimary || event.button !== 0) return
    suppressClick.current = false
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false }
  }
  function moveGesture(event: PointerEvent<HTMLDivElement>) {
    const start = gesture.current
    if (!start || start.id !== event.pointerId) return
    const dx = event.clientX - start.x, dy = event.clientY - start.y
    if (!start.dragging && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      start.dragging = true
      event.currentTarget.setPointerCapture(event.pointerId)
    }
  }
  function endGesture(event: PointerEvent<HTMLDivElement>) {
    const start = gesture.current
    gesture.current = null
    if (!start || start.id !== event.pointerId || !start.dragging) return
    suppressClick.current = true
    const dx = event.clientX - start.x
    if (Math.abs(dx) >= 36) choose(selectedIndex + (dx < 0 ? 1 : -1), true)
  }
  const swipe = {
    onPointerDown: startGesture,
    onPointerMove: moveGesture,
    onPointerUp: endGesture,
    onPointerCancel: () => { gesture.current = null },
    onClickCapture: (event: MouseEvent) => {
      if (suppressClick.current) { event.preventDefault(); event.stopPropagation(); suppressClick.current = false }
    },
  }
  const fade = reduced ? { duration: 0 } : { duration: 0.32, ease: [0.22, 1, 0.36, 1] as const }

  const stage = <div className="avatar-picker-stage" data-no-native-drag data-draggable={!disabled && choices.length > 1 || undefined} data-waiting={pulsing || undefined} {...swipe}>
      {/* Keyed so the light swells once on every change (CSS; none under reduced motion). */}
      <div key={selected?.id ?? 'none'} className="avatar-picker-halo" aria-hidden="true" />
      <figure className="avatar-picker-figure" aria-labelledby={nameId}>
        {current
          ? <>
            {/* The chosen avatar's still, in the model's place, from the moment nothing else is on the stage; it goes
                once the model is in (or stays: the model failed). Never under a model that is leaving. */}
            {standIn && <div key={current.key} className="avatar-picker-still" data-standin data-poster={poster ? '' : undefined} data-out={standInOut || undefined} aria-hidden="true">
              <StageStill avatar={selected} poster={poster} fallback={fallback} onDone={posterDone} />
            </div>}
            {previews.map(({ entry, leaving }) => <AvatarModelPreview key={entry.key} avatarKey={entry.key} model={entry.model} leaving={leaving} poster={Boolean(avatarPoster(entry.model))}
              onShown={() => {
                if (leaving) return
                setFailedPreview(previous => previous?.key === entry.key && previous.generation === previewGeneration ? null : previous)
                setView(previous => previewShown(previous, entry.key))
              }}
              onFailed={retry => {
                if (leaving) return
                setFailedPreview({ key: entry.key, generation: previewGeneration, retry })
                setView(previous => previewFailed(previous, entry.key))
              }} />)}
          </>
          : <>
            {previews.map(({ entry }) => <AvatarModelPreview key={entry.key} avatarKey={entry.key} model={entry.model} leaving poster={Boolean(avatarPoster(entry.model))} />)}
            {/* Not under another avatar's model fading out; under this avatar's own (given up after 10 s) it stays put. */}
            {previews.every(({ entry }) => entry.key === previewKey) && <div className="avatar-picker-still" data-poster={poster ? '' : undefined} aria-hidden="true"><StageStill avatar={selected} poster={poster} fallback={fallback} onDone={posterDone} /></div>}
          </>}
      </figure>
    </div>
  const caption = <div className="avatar-picker-caption">
      <AnimatePresence mode="wait" initial={false}>
        <motion.p key={selected?.id ?? 'none'} id={nameId} className="avatar-picker-name" title={selectedName}
          initial={reduced ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={reduced ? { opacity: 1 } : { opacity: 0, y: -4 }} transition={fade}>
          {loading
            ? <span className="skeleton-line inline-block h-[0.9em] w-24 rounded-control align-middle" aria-hidden="true" />
            : selectedName}
        </motion.p>
      </AnimatePresence>
      {greeting && <p className="avatar-picker-greeting">{greeting}</p>}
      {currentFailed && <div className="avatar-picker-model-status" data-failed="true" role="status">
        <span>움직이는 모습을 불러오지 못했어요.</span>
        <button type="button" className="avatar-picker-retry" aria-label={`${selectedName} 다시 불러오기`} onClick={() => { setFailedPreview(null); currentFailed.retry() }}>다시 시도</button>
      </div>}
    </div>
  const credit = hasLive2D && <p className="avatar-picker-credit">{LIVE2D_CREDIT}</p>

  if (layout === 'arc') {
    return <fieldset ref={root} disabled={disabled} className="avatar-picker" data-layout="arc" data-size={size} aria-describedby={choices.length > 1 ? hintId : undefined}>
      <legend className="sr-only">내 아바타 선택</legend>
      {choices.length > 1 && <p id={hintId} className="sr-only">위아래 방향키, 휠, 위아래로 끌기로 다른 아바타를 고를 수 있어요.</p>}
      {choices.length
        ? <AvatarArcRail choices={choices} selectedIndex={selectedIndex} disabled={disabled} reduced={reduced} name={radioName}
          portraitOf={avatar => <AvatarPortrait avatar={avatar} fallback={fallback} />} onChoose={(index, focus) => choose(index, focus)} pageKeys={pageKeys} />
        // The rail keeps its place: one empty slot where the choice would sit, the note under it.
        : <div className="avatar-arc" data-empty>
          <span className="avatar-arc-empty-slot" aria-hidden="true" />
          {loading
            ? <p className="sr-only" role="status">{LOADING_AVATARS}</p>
            : <p className="avatar-picker-empty" role="status">{EMPTY_AVATARS}</p>}
        </div>}
      <div
        ref={mainRef}
        className="avatar-picker-main"
        style={arcSize ? {
          '--arc-stage-w': `${Math.min(arcSize.w, arcSize.h * 0.8)}px`,
          '--arc-stage-h': `${Math.min(arcSize.h, arcSize.w * 1.25)}px`,
        } as CSSProperties : undefined}
      >
        {stage}
        {caption}
        {credit}
      </div>
      {/* Visual only: the same words are the group's description (the sr-only line above). */}
      <AnimatePresence>
        {hintShown && hintable && <motion.p key="hint" className="avatar-arc-hint" aria-hidden="true"
          initial={reduced ? false : { opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, x: -4 }} transition={fade}>
          <Icon name="chevronsVertical" size={16} className="avatar-arc-hint-icon" />
          <span>휠 · 위아래로 끌기 · ↑↓ 키로<br />다른 아바타를 골라요</span>
        </motion.p>}
      </AnimatePresence>
    </fieldset>
  }

  return <fieldset ref={root} disabled={disabled} className="avatar-picker" data-size={size} aria-describedby={choices.length > 1 ? hintId : undefined}>
    <legend className="sr-only">내 아바타 선택</legend>
    {choices.length > 1 && <p id={hintId} className="sr-only">방향키나 좌우로 밀어서 다른 아바타를 고를 수 있어요.</p>}

    {stage}

    {caption}

    {choices.length
      ? <div ref={rail} className="avatar-picker-rail" data-fit={fits || undefined} data-no-native-drag data-draggable={!disabled && choices.length > 1 || undefined} {...swipe}>
        <div className="avatar-picker-track" style={{ '--rail-index': selectedIndex } as CSSProperties}>
          {choices.map((avatar, index) => {
            const checked = index === selectedIndex
            return <label key={avatar.id} className="avatar-picker-option" title={avatar.name}
              data-distance={Math.min(3, Math.abs(index - selectedIndex))} data-checked={checked || undefined}>
              <input className="sr-only" type="radio" name={radioName} value={avatar.id} aria-label={avatar.name || `아바타 ${index + 1}`}
                checked={checked} disabled={disabled} tabIndex={checked ? 0 : -1} onChange={() => choose(index)} onKeyDown={event => navigate(event, index)} />
              <span className="avatar-picker-thumb"><AvatarPortrait avatar={avatar} fallback={fallback} /></span>
            </label>
          })}
        </div>
      </div>
      : <div className="avatar-picker-rail" data-empty>{loading
        ? <p className="sr-only" role="status">{LOADING_AVATARS}</p>
        : <p className="avatar-picker-empty" role="status">{EMPTY_AVATARS}</p>}</div>}

    {credit}
  </fieldset>
}
