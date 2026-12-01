import { useEffect, useState, type CSSProperties } from 'react'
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
import { GlassDock } from '@/shared/ui/dock/GlassDock'
import { Icon } from '@/shared/ui/Icon'
import { CallMateTitle } from './CallMateTitle'
import { SpeakingMark } from './CallDialogueBox'
import { StageDialogueBox } from './StageDialogueBox'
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
 * A long line scrolls inside the box: while more of it is below, the box says so (`data-more`: the text's lower edge
 * fades). Watched with the host window's own observer (a PIP window keeps reporting while the tab is hidden).
 */
function useMoreBelow(line: string) {
  const [box, setBox] = useState<HTMLDivElement | null>(null)
  const [more, setMore] = useState(false)
  useEffect(() => {
    const text = box?.querySelector<HTMLElement>('.call-dialogue-text')
    if (!box || !text) return
    const update = () => setMore(text.scrollTop + text.clientHeight < text.scrollHeight - 1)
    update()
    text.addEventListener('scroll', update, { passive: true })
    const Observer = (box.ownerDocument.defaultView as (Window & { ResizeObserver?: typeof ResizeObserver }) | null)?.ResizeObserver
    const observer = Observer ? new Observer(update) : null
    observer?.observe(text)
    return () => { text.removeEventListener('scroll', update); observer?.disconnect() }
  }, [box, line])
  return { ref: setBox, more: Boolean(box) && more }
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
 *   passive here: two lines show (one in a very low window, more beside her in a wide one), a longer line scrolls
 *   inside the box and its lower edge fades; three dots while her reply is on its way; 「말하는 중」 on the name tag.
 * - 「누르고 말하기」: the call dock (GlassDock) with the one button beside the box, held to talk, the same 「듣는 중」
 *   pulse; what is heard, the first-use notice and 다시 보내기 · 지우기 (the call screen's bubbles) take the box's place
 *   while they show.
 *
 * `host`: where it is drawn (default the PIP window's body); the UI review draws it into a box of a PIP window's size.
 */
export function ConnectionPip({ target, host, mate, stage, still, speech, speaking = false, waiting = false, background, world = null, affinity = null, time, talk, onTapMate, onReturn }: {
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
  const dialogue = useMoreBelow(line)
  return createPortal(
    <main className="connection-pip" aria-label={`${mate.name} 연결 중`} style={mateColorStyle(mate.id, mate.name) as CSSProperties}>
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
        <div className="connection-pip-mate" onClick={onTapMate} data-tappable={onTapMate ? true : undefined}>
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
          ) : line ? (
            <StageDialogueBox
              boxRef={dialogue.ref}
              data-more={dialogue.more || undefined}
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
        {talk && (
            <GlassDock
              className="connection-pip-dock"
              ariaLabel="미니 모드 연결 컨트롤"
              items={[{
                key: 'microphone',
                label: talk.supported ? (talk.listening ? '듣는 중' : '누르고 말하기') : PUSH_TO_TALK_TEXT.unsupported,
                tooltip: talk.supported ? (talk.listening ? '듣는 중 · 떼면 보내요' : '누르고 말하기') : PUSH_TO_TALK_TEXT.unsupported,
                icon: talk.supported ? 'microphone' : 'microphoneOff',
                disabled: !canTalk,
                listening: talk.listening,
                onAction: () => {},
                onPressStart: talk.start,
                onPressEnd: talk.end,
              }]}
            />
          )}
      </div>
      </div>
    </main>,
    host ?? target.document.body,
  )
}
