import { useEffect, useRef, useState } from 'react'
import { Navigate, useLocation, useParams } from 'react-router'
import { useBackend } from '@/features/backend/backend-context'
import { useDemo } from '@/features/demo/demo-context'
import { availableMates } from '@/features/mates/catalog'
import { CALL_STAGE_GRADIENT, mateAvatar, mateCallBackground, matePortrait } from '@/features/mates/artwork'
import { ChatLogGroups } from '@/features/mates/components/ChatLogGroups'
import { PixelRoofStrip } from '@/shared/ui/pixel/PixelFrame'
import { mateLine, mateLineForState } from '@/features/mates/mate-lines'
import { getDefaultLineForState } from '@/features/auth/login-backgrounds/desktop/mate-reactions'
import { CREDIT_PRICING } from '@/features/credits/credit-utils'
import { useCreditDisplay } from '@/features/attendance/use-credit-display'
import { CallDialogueBox } from '@/features/mates/components/CallDialogueBox'
import { CallAffinityCard } from '@/features/mates/components/CallAffinityCard'
import type { LiveAffinity } from '@/features/mates/call-affinity-live'
import { resolveMateFeatures } from '@/features/mates/mate-features'
import { CallMateTitle } from '@/features/mates/components/CallMateTitle'
import { callWorld } from '@/features/mates/call-world'
import { ChatComposer } from '@/features/session/components/ChatComposer'
import { GlassDock, type GlassDockItem } from '@/shared/ui/dock/GlassDock'
import { PIP_UNSUPPORTED } from '@/features/mates/document-pip'
import { miniModeKind } from '@/features/mates/mini-mode'
import { VIDEO_PIP_TEXT } from '@/features/mates/video-pip'
import { AnimatedClock } from '@/shared/ui/AnimatedClock'
import { AvatarImage } from '@/shared/ui/AvatarImage'
import { AvatarIllustration } from '@/shared/ui/AvatarIllustration'
import { Icon } from '@/shared/ui/Icon'
import { Brand } from '@/shared/ui/Brand'
import { QUICK_REPLIES, TALK_OPTIONS } from '@/features/mates/connection-preferences'
import { MateTap } from '@/features/mates/mate-tap'
import { CAMERA_BACKGROUND_TOOLTIP } from '@/features/media/camera-background-menu'
import { PRACTICE_TAP_EVENT, announcePracticeLine } from './tour-tap'
import { clock } from '@/shared/lib/format'
import { withParticle } from '@/shared/lib/korean'
import '@/features/auth/login-backgrounds/desktop/desktop.css'
import '@/features/mates/mates.css'
import '@/features/mates/connections.css'
import './service-tour.css'

const NOOP = () => {}
/** A fixed, made-up call time for the practice screen. */
const PRACTICE_SECONDS = 12 * 60 + 34
/** The practice card's made-up value: 「1단계 · 처음 만남」 a third of the way to 「아는 사이」 (the table's first hour: 38 minutes left). */
const PRACTICE_AFFINITY: LiveAffinity = { stage: 1, top: false, ratio: 0.37, leftSeconds: 0.63 * 3600, held: false }

/**
 * Practice call screen for the service tour (`/tour/call/:mateId?tour=…`). Same look as the real call screen
 * (ConnectionPage: the same classes and shared parts — titlebar, stage, 「나」 tile, glass dock, chat), but with fake
 * state only: no session is created, no credits are used, no camera or microphone is requested, no 미니 모드 window opens
 * and no event, reaction or message API is called. Every control is inert (the tour keeps the app inert anyway), except
 * that the 「대화·반응」 step lets the user press the mate's face: she hops and says one of her lines, locally.
 * The mate is the still portrait. Outside the tour the address leads home.
 */
export default function TourCallPage() {
  const { mateId } = useParams()
  const location = useLocation()
  const backend = useBackend()
  const { state } = useDemo()
  const [draft, setDraft] = useState('')
  const [pipKind] = useState(() => miniModeKind())
  const [bgFailed, setBgFailed] = useState(false)
  // 「말하는 중」 on the box's name tag while her greeting types (as on the call screen).
  const [greeting, setGreeting] = useState(false)
  const stageWrapRef = useRef<HTMLDivElement>(null)
  const showAffinity = resolveMateFeatures(import.meta.env.DEV, new URLSearchParams(location.search).get('features')).affinity
  // The call screen's 「남은 크레딧」 chip, from the same balance (use-credit-display.ts); nothing is asked for here.
  const credits = useCreditDisplay().value
  const mate = availableMates(backend.home).find((value) => value.id === mateId)
  // The 「대화·반응」 step lets the user press her face (TourMateTap.tsx → tour-tap.ts): the call's own reaction without
  // the face and the voice (a hop and one of her scene's lines in the dialogue box), nothing sent anywhere. The lines
  // and the cooldown are the real call's (mate-tap.ts); the practice scene is the first one.
  const [tapper] = useState(() => new MateTap())
  const [tapLine, setTapLine] = useState<{ key: string; text: string; at: number } | null>(null)
  const [bounce, setBounce] = useState(0)
  const taps = useRef(0)
  const practiceMateId = mate?.id
  useEffect(() => {
    if (!practiceMateId) return
    const onTap = () => {
      const reaction = tapper.tap(practiceMateId, 1, false)
      if (!reaction) return
      const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      if (!calm) setBounce((value) => value + 1)
      taps.current += 1
      setTapLine({ key: `practice-tap-${taps.current}`, text: reaction.line, at: Date.now() })
      // Read out by the tour layer (this screen is inert under the tour, so its own live region is silent).
      announcePracticeLine(reaction.line)
    }
    window.addEventListener(PRACTICE_TAP_EVENT, onTap)
    return () => window.removeEventListener(PRACTICE_TAP_EVENT, onTap)
  }, [practiceMateId, tapper])
  if (!new URLSearchParams(location.search).get('tour') || !mate) return <Navigate to="/" replace />

  const greet = mateLineForState(mate.id, 'greet', getDefaultLineForState) ?? '왔네! 오늘도 같이 하자.'
  const second = mateLine(mate.id, 'cheer') ?? '좋아, 천천히 같이 해 보자.'
  const messages = [
    { id: 'practice-1', sender: 'character' as const, text: greet },
    { id: 'practice-2', sender: 'user' as const, text: '오늘은 영어 단어 외울 거야' },
    { id: 'practice-3', sender: 'character' as const, text: second },
  ]
  // The call screen's dock groups (ConnectionPage): 대화 | 기기 | 화면 | 끊기.
  const dockItems: GlassDockItem[] = [
    { group: '대화', key: 'microphone', label: '누르고 말하기', tooltip: '누르고 말하기', icon: 'microphone', onAction: NOOP },
    { group: '대화', key: 'chat', label: '채팅 닫기', tooltip: '채팅 닫기', icon: 'chat', pressed: true, expanded: true, controls: 'tour-call-chat', onAction: NOOP },
    // 「메이트 음성」 shown as on the call screen (off, its default); nothing is asked for here.
    { group: '대화', key: 'voice', label: '메이트 음성 켜기', tooltip: '메이트 음성 켜기', icon: 'volumeOff', pressed: false, onAction: NOOP },
    { group: '기기', key: 'camera', label: '카메라 켜기', tooltip: '카메라 켜기', icon: 'videoOff', device: true, onAction: NOOP },
    // 「내 화면」 as on the call screen (ConnectionPage, #266): next to the camera, the same icon and tooltip. Inert like the
    // rest (the tour keeps the app inert): no panel opens, nothing is saved or asked for.
    { group: '기기', key: 'background', label: '내 화면', tooltip: CAMERA_BACKGROUND_TOOLTIP, icon: 'image', secondary: true, onAction: NOOP },
    // As on the call screen: Safari's 미니 모드(보기 전용); dimmed, saying where 미니 모드 works, in a browser with none.
    pipKind === 'video'
      ? { group: '화면', key: 'pip', label: VIDEO_PIP_TEXT.open, tooltip: `${VIDEO_PIP_TEXT.label} · ${VIDEO_PIP_TEXT.hint}`, icon: 'pip', secondary: true, onAction: NOOP }
      : { group: '화면', key: 'pip', label: '미니 모드로 띄우기', tooltip: pipKind === 'document' ? '미니 모드' : PIP_UNSUPPORTED, icon: 'pip', unavailable: pipKind === 'none', secondary: true, onAction: NOOP },
    { group: '화면', key: 'fullscreen', label: '전체화면 전환', tooltip: '전체화면', icon: 'expand', secondary: true, onAction: NOOP },
    { group: '화면', key: 'settings', label: '설정', tooltip: '설정', icon: 'sliders', secondary: true, onAction: NOOP },
    { group: '끊기', key: 'leave', label: '연결 끊기', tooltip: '연결 끊기', icon: 'phoneOff', tone: 'danger', onAction: NOOP },
  ]

  return (
    <main id="main-content" tabIndex={-1} className="connection-page tour-call focus:outline-none" data-tour-practice>
      <p className="tour-call-badge" role="note">
        <Icon name="info" size={15} />
        연습 화면이에요 · 실제로 연결되지 않아요
      </p>
      <div className="connection-screen">
        <header className="desktop-window-titlebar mate-window-titlebar-static connection-titlebar">
          <div className="connection-titlebar-left">
            <span className="connection-titlebar-brand"><Brand /></span>
            <span className="connection-titlebar-divider" aria-hidden="true" />
            <CallMateTitle name={mate.name} tag={mate.callTag} world={callWorld()} />
          </div>
          {/* The middle of the bar (the call screen's): 대화 모드 │ 말 걸기. */}
          <div className="connection-titlebar-center">
            <div className="connection-mode-segment" role="group" aria-label="대화 모드">
              <button type="button" className="connection-mode-option" data-active aria-pressed onClick={NOOP}><span>기본<span className="connection-mode-detail connection-mode-detail--free"> · 크레딧 없음</span></span></button>
              <button type="button" className="connection-mode-option" aria-pressed={false} onClick={NOOP}><span>고급<span className="connection-mode-detail"> · 1턴 {CREDIT_PRICING.advanced}</span></span></button>
            </div>
            <span className="connection-titlebar-divider" aria-hidden="true" />
            <div className="connection-talk" role="radiogroup" aria-label="말 걸기 빈도">
              <span className="connection-talk-label" aria-hidden="true"><Icon name="chat" size={13} /><span className="connection-talk-label-text">말 걸기</span></span>
              {TALK_OPTIONS.map((option) => (
                <button key={option.value} type="button" role="radio" aria-checked={option.value === 'sometimes'} title={option.description} className="connection-talk-option" onClick={NOOP}>
                  {option.label}
                </button>
              ))}
            </div>
          </div>
          {/* The call screen's right end (ConnectionPage): ? · 남은 크레딧 · 연결 시간, all open. */}
          <div className="connection-titlebar-right">
            {credits !== null && (
              <span className="connection-titlebar-chip connection-credit-chip">
                <Icon name="coin" size={14} className="credit-coin" />
                <span className="connection-chip-caption connection-chip-long">남은</span>
                <span className="connection-chip-value">{credits.toLocaleString('ko-KR')}</span>
              </span>
            )}
            <time className="connection-timer" aria-label="연결 시간">
              <AnimatedClock value={clock(PRACTICE_SECONDS)} />
            </time>
          </div>
        </header>

        <div className="connection-content" data-chat>
          <div ref={stageWrapRef} className="connection-stage-wrap">
            <div className="connection-stage" data-layout="mate">
              {/* The 친밀도 card (the call screen's): a made-up, fixed value — the practice never reads or counts anything. */}
              {showAffinity && <CallAffinityCard view={PRACTICE_AFFINITY} stageName="처음 만남" nextStageName="아는 사이" tour="call-affinity" />}
              <section className="connection-mate" aria-label={mate.name} data-speaking={greeting || undefined} style={{ background: CALL_STAGE_GRADIENT }} data-tour="call-mate">
                {!bgFailed && (
                  <img src={mateCallBackground(mate.id).landscape} alt="" aria-hidden="true" className="connection-mate-bg-img" draggable={false} onError={() => setBgFailed(true)} />
                )}
                <div className="connection-mate-figure">
                  <img key={bounce} data-bounce={bounce > 0 || undefined} src={matePortrait(mate.id, mate.image)} width={800} height={600} alt="" className="connection-mate-fallback-img" />
                </div>
              </section>
              {/* `call-self` (top-right) and `call-line` (the dialogue box): kept clear by the tour mascot (tour-steps.ts
                  CALL_AVOID). */}
              <section className="connection-self desktop-window" aria-label="내 화면" data-tour="call-self">
                <div className="connection-self-titlebar">
                  <span className="connection-self-title">나</span>
                  <span className="connection-self-camera-state" aria-hidden="true">
                    <span className="connection-self-camera-dot" />
                    <Icon name="videoOff" size={12} />
                  </span>
                </div>
                <div className="connection-self-body">
                  <div className="connection-avatar">
                    {state.profile.profileImage ? <AvatarImage src={state.profile.profileImage} alt="내 아바타" placeholder={<AvatarIllustration settings={state.profile.avatar} />} /> : <Icon name="user" size={32} />}
                  </div>
                </div>
              </section>
              {/* The call screen's dialogue box (CallDialogueBox) with her greeting: types once, then stays. */}
              <CallDialogueBox name={mate.name} line={tapLine ?? { key: 'practice-greet', text: greet, at: 0 }} speaking={greeting} onTypingChange={setGreeting} persist tour="call-line" />
            </div>
            <div className="tour-call-dock" data-tour="call-dock">
              <GlassDock className="connection-controls" ariaLabel="연결 컨트롤" containerRef={stageWrapRef} items={dockItems} moreLabel="추가 도구" moreMenuLabel="추가 연결 도구" />
            </div>
          </div>

          <aside id="tour-call-chat" className="connection-chat desktop-window" aria-labelledby="tour-call-chat-title">
            {/* The call's chat head (P1, 2026-11-28): her mini profile; the practice says so instead of the call time. */}
            <header className="connection-chat-head">
              <PixelRoofStrip />
              <span className="connection-chat-avatar" aria-hidden="true">
                <img src={mateAvatar(mate.id, mate.image)} width={36} height={36} alt="" draggable={false} />
                <span className="connection-chat-status-dot" />
              </span>
              <div className="connection-chat-who">
                <h2 id="tour-call-chat-title">{mate.name}<span className="sr-only">{withParticle(mate.name, '과', '와').slice(mate.name.length)} 대화</span></h2>
                <p className="connection-chat-status">연습 통화 중</p>
              </div>
            </header>
            <div className="connection-messages" role="log" aria-label={`${withParticle(mate.name, '과', '와')} 대화`}>
              <ChatLogGroups lines={messages} mateName={mate.name} mateFace={mateAvatar(mate.id, mate.image)} userName={state.profile.name} typing={false} />
            </div>
            <div data-tour="call-composer">
              {/* Sending does nothing here: the practice never reaches the message API. */}
              <ChatComposer
                name={mate.name}
                text={draft}
                onChange={setDraft}
                onSend={async () => false}
                sendDisabled
                hint
                quickReplies={QUICK_REPLIES}
                onQuickReply={NOOP}
                talk={{ supported: true, listening: false, disabled: false, label: '누르고 말하기', onPressStart: NOOP, onPressEnd: NOOP }}
              />
            </div>
          </aside>
        </div>
      </div>
    </main>
  )
}
