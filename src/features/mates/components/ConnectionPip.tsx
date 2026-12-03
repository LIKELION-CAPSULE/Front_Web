import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import type { AvailableMate } from '../catalog'
import type { SessionModelStage } from '@/features/live2d/session-model'
import { Live2DFigure } from '@/features/live2d/components/Live2DFigure'
import { CALL_STAGE_GRADIENT, mateCallBackground, matePortrait } from '@/features/mates/artwork'
import { mateColorStyle } from '@/features/mates/capsule-jar/capsule-jar-theme'
import { callWorldLabel, type CallWorld } from '@/features/mates/call-world'
import { episodeLabel } from '@/features/mates/mate-worlds'
import type { LiveAffinity } from '@/features/mates/call-affinity-live'
import { CallAffinityCard } from './CallAffinityCard'
import { PUSH_TO_TALK_STATUS_LABEL, PUSH_TO_TALK_TEXT, type PushToTalkSnapshot } from '@/features/mates/push-to-talk'
import { Button } from '@/shared/ui/Button'
import { GlassDock, type GlassDockItem } from '@/shared/ui/dock/GlassDock'
import { Icon } from '@/shared/ui/Icon'
import { CallMateTitle } from './CallMateTitle'
import { SpeakingMark } from './CallDialogueBox'
import { StageDialogueBox } from './StageDialogueBox'
import { ChatComposer } from '@/features/session/components/ChatComposer'
import { useReducedMotion } from '@/shared/lib/use-reduced-motion'
import type { CallChatNotice } from '@/features/mates/call-chat-send'
import {
  PIP_LINE_SETTLE_MS, PIP_NOTICE_MS, pipChatCompact, pipDialogueMode, pipLineContinues, pipLineSettled, pipRevealTextHeight, pipRevealTop,
} from '@/features/mates/pip-dialogue'
import {
  PIP_OVERLAY_STEPS, pipFaceRect, pipOverlayPlace, pipOverlayRevealTop, type PipFraming, type PipLayout, type PipRect,
} from '@/features/mates/pip-overlay'
// The call screen's own styles (titlebar mate line, 누르고 말하기 bubble, the tap button), then the fit to a small window.
import '@/features/auth/login-backgrounds/desktop/desktop.css'
import '../connections.css'
import '../connection-pip.css'

/** 「누르고 말하기」 from the PIP window: the same recognizer as the call screen's dock (use-push-to-talk.ts). */
export type PipTalk = {
  supported: boolean
  listening: boolean
  text: string
  notice: string
  disabled: boolean
  start: () => void
  end: () => void
  /** Where the press is (the call screen's labels: 듣는 중 · 보낼게요 · 보내는 중 · 못 보냈어요). */
  status?: PushToTalkSnapshot['status']
  noticeTone?: PushToTalkSnapshot['noticeTone']
  /** The first-use notice is due: shown here while the PIP window is where the user talks. */
  privacy?: boolean
  onPrivacyShown?: () => void
  /** The heard sentence could not go out: 다시 보내기 (and 지우기 with `dismiss`). */
  unsent?: boolean
  retry?: () => void
  dismiss?: () => void
}

/**
 * The chat box in the PIP window (2026-12-03): the call screen's own — the same text (`draft`), the same `send`
 * (ConnectionPage `sendTyped`), closed by the same rule (call-chat-send.ts `callChatClosed`) — so a line sent here is in
 * the call's chat log as any other.
 */
export type PipChat = {
  text: string
  onChange: (text: string) => void
  onSend: (text: string) => Promise<boolean>
  sendDisabled: boolean
  /** Her reply is on its way (the send button's spinner). */
  waiting: boolean
  placeholder?: string
  /** What the call screen says about sending, in its words (call-chat-send.ts `callChatNotice`). */
  notice?: CallChatNotice | null
}

/**
 * Her line in the box (pip-dialogue.ts): while she says it (the reply streaming in, 「말하는 중」, her reply on its way)
 * the box keeps its size and follows the newest text; a while after she is done a longer line opens the box upward over
 * the stage's lower part (never over her face) so all of it shows, and a line longer still scrolls in the open box. A
 * new line, or her next reply on its way, puts the box back. While more of it is below, the box says so (`data-more`:
 * the text's lower edge fades). Timers and observers are the PIP window's own (they keep running while the tab is
 * hidden).
 */
/** Overlay layout: where her face is (px from the window's top), so her opened line stays under it. */
type OverlayFace = { wide: boolean; faceBottom: number; headBottom: number }

function usePipDialogue(line: string, { speaking, waiting, view, face }: { speaking: boolean; waiting: boolean; view: Window; face: OverlayFace | null }) {
  const [box, setBox] = useState<HTMLDivElement | null>(null)
  const [more, setMore] = useState(false)
  const [overflows, setOverflows] = useState(false)
  const [openHeight, setOpenHeight] = useState(0)
  const [settled, setSettled] = useState(false)
  // The line as last seen and how many new lines came (React's "adjust state while rendering" pattern).
  const [seen, setSeen] = useState(line)
  const [lineId, setLineId] = useState(0)
  const fresh = line !== seen && !pipLineContinues(seen, line)
  if (line !== seen) setSeen(line)
  if (fresh) setLineId(id => id + 1)
  const nextSettled = pipLineSettled({ settled, fresh, waiting, speaking, quiet: false })
  if (nextSettled !== settled) setSettled(nextSettled)
  useEffect(() => {
    if (settled || waiting || speaking || !line) return
    const timer = view.setTimeout(() => setSettled(pipLineSettled({ settled: false, fresh: false, waiting: false, speaking: false, quiet: true })), PIP_LINE_SETTLE_MS)
    return () => view.clearTimeout(timer)
  }, [line, settled, waiting, speaking, view])
  const mode = pipDialogueMode({ settled, overflows })
  const reduced = useReducedMotion()
  /** Following the newest text until the user scrolls up (their own reading); a new line follows again. */
  const pinned = useRef(true)
  /** Until when scroll events are the box's own smooth scroll (not the user's). */
  const ownScroll = useRef(0)
  useLayoutEffect(() => {
    pinned.current = true
    const text = box?.querySelector<HTMLElement>('.call-dialogue-text')
    if (text) text.scrollTop = 0
  }, [box, lineId])
  useLayoutEffect(() => {
    const text = box?.querySelector<HTMLElement>('.call-dialogue-text')
    if (!box || !text) return
    const measure = () => {
      const style = view.getComputedStyle(text)
      const base = parseFloat(style.minHeight) || 0
      const content = text.scrollHeight
      setOverflows(content > base + 1)
      const root = box.closest('.connection-pip')
      const stage = root?.querySelector('.connection-pip-stage')?.getBoundingClientRect()
      const panel = root?.querySelector('.connection-pip-panel')?.getBoundingClientRect()
      if (stage && panel) {
        const rect = box.getBoundingClientRect()
        const frame = root?.getBoundingClientRect()
        // Overlay: the window's px → the page's (the review page's box may be zoomed).
        const top = face && root && frame
          ? frame.top + pipOverlayRevealTop(face) * (frame.height / (root.clientHeight || 1))
          : pipRevealTop({ stacked: panel.top >= stage.bottom - 1, stageTop: stage.top, stageHeight: stage.height, panelTop: panel.top })
        setOpenHeight(pipRevealTextHeight({ top, boxBottom: rect.bottom, chrome: rect.height - text.clientHeight, base, content, line: parseFloat(style.lineHeight) || 0 }))
      }
      setMore(text.scrollTop + text.clientHeight < text.scrollHeight - 1)
    }
    measure()
    const scrolled = () => {
      if (view.performance.now() > ownScroll.current) pinned.current = text.scrollTop + text.clientHeight >= text.scrollHeight - 4
      setMore(text.scrollTop + text.clientHeight < text.scrollHeight - 1)
    }
    text.addEventListener('scroll', scrolled, { passive: true })
    const Observer = (view as Window & { ResizeObserver?: typeof ResizeObserver }).ResizeObserver
    const observer = Observer ? new Observer(measure) : null
    observer?.observe(text)
    // The stage changes height without the window doing so (the chat box opened in a very small window).
    const root = box.closest('.connection-pip')
    const stage = root?.querySelector('.connection-pip-stage')
    if (root) observer?.observe(root)
    if (stage) observer?.observe(stage)
    return () => { text.removeEventListener('scroll', scrolled); observer?.disconnect() }
  }, [box, line, mode, view, face])
  // Follow: the newest text in sight while she says it. Open: from the line's start.
  useLayoutEffect(() => {
    const text = box?.querySelector<HTMLElement>('.call-dialogue-text')
    if (!text) return
    if (mode === 'open') { text.scrollTop = 0; return }
    if (mode !== 'follow' || !pinned.current) return
    const end = text.scrollHeight - text.clientHeight
    if (end <= text.scrollTop + 1) return
    ownScroll.current = view.performance.now() + 600
    text.scrollTo({ top: end, behavior: reduced ? 'auto' : 'smooth' })
  }, [box, line, mode, reduced, view])
  return { ref: setBox, more: Boolean(box) && more, open: mode === 'open', openHeight }
}

/** Her window's size: a very small one puts the chat box behind a 「채팅」 button (the stage keeps its room). */
function usePipCompact(root: HTMLElement | null, view: Window) {
  const [compact, setCompact] = useState(false)
  useLayoutEffect(() => {
    if (!root) return
    const update = () => setCompact(pipChatCompact(root.clientWidth, root.clientHeight))
    update()
    const Observer = (view as Window & { ResizeObserver?: typeof ResizeObserver }).ResizeObserver
    const observer = Observer ? new Observer(update) : null
    observer?.observe(root)
    return () => observer?.disconnect()
  }, [root, view])
  return compact
}

/**
 * The overlay layout's framing (pip-overlay.ts): measures the head, the panel's parts and the 친밀도 card laid over the
 * stage, then places her still box so her face lies between them. A window too small for that gives up a step of UI
 * (`PIP_OVERLAY_STEPS`) and measures again — in layout effects, so no step is ever painted. A new window size starts
 * from the full UI again.
 */
function usePipOverlay(root: HTMLElement | null, enabled: boolean, view: Window) {
  const [size, setSize] = useState('')
  const [step, setStep] = useState(0)
  const [stepFor, setStepFor] = useState('')
  const [placed, setPlaced] = useState<{ framing: PipFraming; wide: boolean; headBottom: number } | null>(null)
  if (size !== stepFor) { setStepFor(size); setStep(0) }
  useLayoutEffect(() => {
    if (!enabled || !root) return
    const update = () => setSize(`${root.clientWidth}x${root.clientHeight}`)
    update()
    const Observer = (view as Window & { ResizeObserver?: typeof ResizeObserver }).ResizeObserver
    const observer = Observer ? new Observer(update) : null
    observer?.observe(root)
    return () => observer?.disconnect()
  }, [root, enabled, view])
  useLayoutEffect(() => {
    if (!enabled || !root) return
    const head = root.querySelector<HTMLElement>('.connection-pip-head')
    const panel = root.querySelector<HTMLElement>('.connection-pip-panel')
    if (!head || !panel) return
    const measure = () => {
      const frame = root.getBoundingClientRect()
      const k = root.clientWidth / (frame.width || 1)
      const rel = (element: Element): PipRect => {
        const rect = element.getBoundingClientRect()
        return { top: (rect.top - frame.top) * k, bottom: (rect.bottom - frame.top) * k, left: (rect.left - frame.left) * k, right: (rect.right - frame.left) * k }
      }
      const width = root.clientWidth
      const height = root.clientHeight
      const wide = width / height >= 5 / 4
      const headRect = rel(head)
      const parts = [...panel.children].filter(element => element.matches('.connection-pip-talk, .connection-pip-dock, .connection-pip-chat')).map(rel)
      const card = root.querySelector<HTMLElement>('.connection-affinity-card')
      const blocks = card && card.getClientRects().length ? [rel(card)] : []
      const free = {
        top: headRect.bottom,
        bottom: wide || !parts.length ? height : Math.min(...parts.map(part => part.top)),
        left: 0,
        right: wide ? rel(panel).left : width,
      }
      const { framing, fits } = pipOverlayPlace({ height, free, blocks, wide })
      if (!fits && step < PIP_OVERLAY_STEPS.length) { setStep(step + 1); return }
      setPlaced(current => current && sameFraming(current.framing, framing) && current.wide === wide && current.headBottom === headRect.bottom
        ? current
        : { framing, wide, headBottom: headRect.bottom })
    }
    measure()
    const Observer = (view as Window & { ResizeObserver?: typeof ResizeObserver }).ResizeObserver
    const observer = Observer ? new Observer(measure) : null
    observer?.observe(head)
    observer?.observe(panel)
    return () => observer?.disconnect()
  }, [root, enabled, step, size, view])
  return enabled ? { step, placed } : { step: 0, placed: null }
}

function sameFraming(a: PipFraming, b: PipFraming) {
  return Math.abs(a.top - b.top) < 0.5 && Math.abs(a.left - b.left) < 0.5 && Math.abs(a.height - b.height) < 0.5
}

/** What the call screen says about sending (credit-gate, the chat's error, the day's cap), shown a few seconds here. */
function usePipNotice(notice: CallChatNotice | null | undefined, view: Window) {
  const key = notice?.key ?? null
  const [current, setCurrent] = useState(key)
  const [gone, setGone] = useState(false)
  // A new notice (or the same words said again after they cleared) shows again.
  if (key !== current) { setCurrent(key); setGone(false) }
  useEffect(() => {
    if (!key) return
    const timer = view.setTimeout(() => setGone(true), PIP_NOTICE_MS)
    return () => view.clearTimeout(timer)
  }, [key, view])
  return notice && !gone ? notice : null
}

function PipPrivacy({ onShown }: { onShown?: () => void }) {
  useEffect(() => { onShown?.() }, [onShown])
  return <p className="connection-stt-privacy">{PUSH_TO_TALK_TEXT.privacy}</p>
}

/**
 * The connection in a Document Picture-in-Picture window (2026-11-29 redesign): the call screen made small, in its own
 * language — no new styles of its own beyond the fit.
 *
 * - Head: the call titlebar's mate line (CallMateTitle: the green dot, her name, 「같은 반 짝꿍」), the call time and the
 *   way back (「연결 화면으로 돌아가기」). The 친밀도 (stage, gauge, percent: CallAffinityCard `compact`) sits on the stage's
 *   top left, in place of the long world chip (2026-12-01); the world itself is only a short 「EP.01」 tag after the
 *   relation line. A very small stage drops the card, a narrow window drops the relation line and the tag (the name,
 *   the time and the way back always stay).
 * - Stage: the call's background (the server's episode picture, else the usual room), a little dimmer and softer
 *   behind her; the same live model (the canvas moves here, nothing reloads), or her still when the model is missing
 *   or broke (the stage swaps its canvas for the still by itself).
 * - Stage and panel apart (2026-11-29 feedback: the face was covered): the stage holds only her and the small 친밀도 card,
 *   framed so her eyes sit at about 38% of its height; everything else is in the panel under it (beside it in a wide
 *   window), so no state ever covers her eyes or mouth.
 * - Her line: the call's dialogue box (StageDialogueBox: the stepped corners and roof the design system allows on it),
 *   passive here: two lines show (one in a very low window, more beside her in a wide one). A longer line (2026-12-03):
 *   while she says it the box follows the newest text; once she is done the box opens upward over the stage's lower part
 *   (the stage's lower part only, under her chin; in a wide window up the panel) so all of it shows, and only a line
 *   longer still scrolls with its lower edge faded (usePipDialogue). Three dots while her reply is on its way;
 *   「말하는 중」 on the name tag.
 * - 채팅 (2026-12-03): the call screen's chat box (ChatComposer, one line here) under the line and the dock — the same
 *   text, `send` and closed rule as the call screen's, so what is sent here is in the call's chat log. What the call
 *   screen says about sending (credits, the error, the day's cap) shows a few seconds in the box's place. A very small
 *   window keeps the chat box behind a 「채팅」 button in the dock (Esc puts it away).
 * - 「누르고 말하기」: the call dock (GlassDock) with the one button beside the box, held to talk, the same 「듣는 중」
 *   pulse; what is heard, the first-use notice and 다시 보내기 · 지우기 (the call screen's bubbles) take the box's place
 *   while they show.
 *
 * - `layout="overlay"` (2026-12-03 prototype, DEV · mock only: `localStorage['capsule:pip-layout'] = 'overlay'` or
 *   `?pipLayout=overlay`): the stage fills the window, the head and the panel lie over it on gradients, and she is
 *   framed so her eyes and mouth stay between them (usePipOverlay, pip-overlay.ts); a window too small for that gives up
 *   UI in `PIP_OVERLAY_STEPS` order.
 *
 * `host`: where it is drawn (default the PIP window's body); the UI review draws it into a box of a PIP window's size.
 */
export function ConnectionPip({ target, host, mate, stage, still, speech, speaking = false, waiting = false, background, world = null, affinity = null, time, talk, chat, layout = 'split', onTapMate, onReturn }: {
  target: Window
  host?: Element | null
  mate: AvailableMate
  stage: SessionModelStage | null
  /** The still shown without a model (the call screen's, wearing this connection's outfit); default: the card still. */
  still?: string
  /** Her latest line (none: no box). */
  speech?: string
  /** Her mouth moves or her voice plays: 「말하는 중」. */
  speaking?: boolean
  /** Her reply is on its way (the box with three dots). */
  waiting?: boolean
  /** The call stage's background picture (ConnectionPage: the server's episode picture, else the usual room). */
  background?: string
  /** The world the call is in: only its short 「EP.01」 shows, after the relation line (the whole name is the tag's title). */
  world?: CallWorld | null
  /** The 친밀도 of this call, small on the stage's top left (where the world chip was; the call screen's card, same numbers). */
  affinity?: { view: LiveAffinity; stageName: string; nextStageName: string | null; leveled?: boolean } | null
  /** The call time as the call screen shows it (「00:12:34」). */
  time?: string
  talk?: PipTalk
  /** The call's chat box (typed lines); a very small window keeps it behind the dock's 「채팅」 button. */
  chat?: PipChat
  /**
   * `split` (the stage between the head and the panel) or the `overlay` prototype (DEV · mock only, pip-overlay.ts): the
   * stage fills the window, the head and the panel lie over it, and she is framed so her face stays between them.
   */
  layout?: PipLayout
  /** A tap on the mate (the same short reaction as on the call screen). */
  onTapMate?: () => void
  onReturn: () => void
}) {
  const room = background ?? mateCallBackground(mate.id).landscape
  const [failed, setFailed] = useState<string | null>(null)
  const status = talk?.status ?? (talk?.listening ? 'listening' : talk?.unsent ? 'unsent' : talk?.text ? 'confirm' : 'idle')
  const heard = talk && (status !== 'idle' || talk.notice || talk.privacy)
  const line = speech?.trim() ? speech : ''
  const canTalk = Boolean(talk?.supported && !talk.disabled)
  // Talking (누르고 말하기 under way) puts the box back like her next reply on its way.
  const [root, setRoot] = useState<HTMLElement | null>(null)
  const overlay = usePipOverlay(root, layout === 'overlay', target)
  const placed = overlay.placed
  const face = useMemo<OverlayFace | null>(() => placed && { wide: placed.wide, faceBottom: pipFaceRect(placed.framing).bottom, headBottom: placed.headBottom }, [placed])
  const dialogue = usePipDialogue(line, { speaking, waiting: waiting || status !== 'idle', view: target, face })
  // Enter while sending is closed says why again (the day's cap stays; its notice showed only a few seconds).
  const [nudge, setNudge] = useState(0)
  const notice = usePipNotice(chat?.notice ? { ...chat.notice, key: `${chat.notice.key}:${nudge}` } : null, target)
  const compactBySize = usePipCompact(root, target)
  // The overlay's steps decide there (its third step is this 「채팅」 button); the window's size decides in `split`.
  const compact = layout === 'overlay' ? overlay.step >= 3 : compactBySize
  const [chatShown, setChatShown] = useState(false)
  const chatId = useId()
  const chatOpen = Boolean(chat) && (!compact || chatShown)
  const chatWrap = useRef<HTMLDivElement>(null)
  // Opened from the dock's 「채팅」 button: the box takes the focus at once.
  useEffect(() => {
    if (chatShown && compact) chatWrap.current?.querySelector('textarea')?.focus()
  }, [chatShown, compact])
  // Esc in a very small window puts the box away again, the focus back on 「채팅」 (the text stays).
  const chatKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const composing = event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229
    if (event.key === 'Enter' && !event.shiftKey && !composing && chat?.sendDisabled && !chat.waiting) setNudge(value => value + 1)
    if (event.key !== 'Escape' || !compact || composing) return
    event.preventDefault()
    setChatShown(false)
    chatWrap.current?.ownerDocument.querySelector<HTMLElement>(`[aria-controls="${chatId}"]`)?.focus()
  }
  const dockItems: GlassDockItem[] = talk ? [{
    key: 'microphone',
    label: talk.supported ? (talk.listening ? '듣는 중' : '누르고 말하기') : PUSH_TO_TALK_TEXT.unsupported,
    tooltip: talk.supported ? (talk.listening ? '듣는 중 · 떼면 보내요' : '누르고 말하기') : PUSH_TO_TALK_TEXT.unsupported,
    icon: talk.supported ? 'microphone' : 'microphoneOff',
    disabled: !canTalk,
    listening: talk.listening,
    onAction: () => {},
    onPressStart: talk.start,
    onPressEnd: talk.end,
  }] : []
  if (chat && compact) {
    dockItems.push({
      key: 'chat',
      label: chatShown ? '채팅 닫기' : '채팅 열기',
      tooltip: chatShown ? '채팅 닫기' : '채팅 열기',
      icon: 'chat',
      pressed: chatShown,
      expanded: chatShown,
      controls: chatId,
      onAction: () => setChatShown(value => !value),
    })
  }
  return createPortal(
    <main
      ref={setRoot}
      className="connection-pip"
      data-layout={layout}
      data-overlay-step={layout === 'overlay' ? overlay.step : undefined}
      aria-label={`${mate.name} 연결 중`} style={mateColorStyle(mate.id, mate.name) as CSSProperties}>
      <header className="connection-pip-head">
        <div className="connection-pip-title">
          <CallMateTitle name={mate.name} tag={mate.callTag} world={null} dotTitle="연결 중" />
          {world && (
            <span className="connection-pip-episode world-episode" title={callWorldLabel(world)}>
              <span className="sr-only">세계관 </span>{episodeLabel(world.episode)}
            </span>
          )}
        </div>
        {time && <time className="connection-pip-time" aria-label="연결 시간">{time}</time>}
        <Button variant="ghost" size="sm" className="connection-pip-return" onClick={onReturn} aria-label="연결 화면으로 돌아가기" title="연결 화면으로 돌아가기">
          <Icon name="pipExit" size={18} />
        </Button>
      </header>

      <div className="connection-pip-body">
      <section className="connection-pip-stage" aria-label={mate.name} data-speaking={speaking || undefined} style={{ background: CALL_STAGE_GRADIENT }}>
        {room !== failed && <img className="connection-pip-bg" src={room} alt="" aria-hidden="true" draggable={false} onError={() => setFailed(room)} />}
        <div
          className="connection-pip-mate"
          onClick={onTapMate}
          data-tappable={onTapMate ? true : undefined}
          style={placed ? { top: placed.framing.top, left: placed.framing.left, width: placed.framing.width, height: placed.framing.height } : undefined}
        >
          {stage
            ? <Live2DFigure stage={stage} />
            : <img className="connection-pip-still" src={still ?? matePortrait(mate.id, mate.image)} width={800} height={600} alt="" draggable={false} />}
        </div>
        {/* The keyboard's way to tap the mate, like the call screen's (shows on focus only). */}
        {onTapMate && <button type="button" className="connection-mate-pet" onClick={onTapMate}>{mate.name} 쓰다듬기</button>}
        {affinity && (
          <CallAffinityCard compact view={affinity.view} stageName={affinity.stageName} nextStageName={affinity.nextStageName} leveled={affinity.leveled} />
        )}
      </section>

      {/* The panel under her (beside her in a wide window): what is heard, or her line, and the dock. Nothing of it lies
          on the stage, so her eyes and mouth stay clear in every state. */}
      <div className="connection-pip-panel">
        <div className="connection-pip-talk">
          {heard ? (
            <div className="connection-stt connection-pip-stt" data-status={status} role="status" aria-live="polite">
              {talk.privacy && <PipPrivacy onShown={talk.onPrivacyShown} />}
              {status !== 'idle' && (
                <p className="connection-stt-text">
                  <span className="connection-stt-label">{PUSH_TO_TALK_STATUS_LABEL[status]}</span>
                  {talk.text || (status === 'listening' ? '말해 보세요…' : '')}
                </p>
              )}
              {talk.unsent && talk.retry && (
                <p className="connection-stt-actions">
                  <button type="button" className="connection-stt-retry" onClick={talk.retry}>다시 보내기</button>
                  {talk.dismiss && <button type="button" className="connection-stt-dismiss" onClick={talk.dismiss}>지우기</button>}
                </p>
              )}
              {talk.notice && <p className="connection-stt-notice" data-tone={talk.noticeTone}>{talk.notice}</p>}
            </div>
          ) : notice ? (
            <div className="connection-stt connection-pip-stt" role="status" aria-live="polite">
              <p className="connection-stt-notice" data-tone={notice.tone}>{notice.text}</p>
            </div>
          ) : line ? (
            <StageDialogueBox
              boxRef={dialogue.ref}
              data-more={dialogue.more || undefined}
              data-open={dialogue.open || undefined}
              style={{ '--pip-open-text': `${dialogue.openHeight}px` } as CSSProperties}
              name={mate.name}
              nameExtras={speaking && <SpeakingMark />}
              passive
              className="connection-pip-dialogue"
              aria-hidden="true"
            >
              {line}
            </StageDialogueBox>
          ) : waiting ? (
            <StageDialogueBox name={mate.name} passive className="connection-pip-dialogue" data-phase="waiting" aria-hidden="true">
              <span className="call-dialogue-dots"><span /><span /><span /></span>
            </StageDialogueBox>
          ) : null}
          {/* Permanently mounted live region so screen readers reliably announce each new PIP line. */}
          <div className="sr-only" role="log" aria-live="polite" aria-label={`${mate.name}의 말`}>
            {line ?? ''}
          </div>
        </div>
        {dockItems.length > 0 && <GlassDock className="connection-pip-dock" ariaLabel="미니 모드 연결 컨트롤" items={dockItems} />}
        {/* The call's chat box, made small: one line, Enter sends (not while a Korean letter is still being put together). */}
        {chat && chatOpen && (
          <div ref={chatWrap} id={chatId} className="connection-pip-chat" onKeyDown={chatKey}>
            <ChatComposer
              name={mate.name}
              text={chat.text}
              onChange={chat.onChange}
              onSend={chat.onSend}
              sendDisabled={chat.sendDisabled}
              waiting={chat.waiting}
              placeholder={chat.placeholder}
            />
          </div>
        )}
      </div>
      </div>
    </main>,
    host ?? target.document.body,
  )
}
