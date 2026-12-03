import { capsuleJarTheme, mateColorStyle } from '@/features/mates/capsule-jar/capsule-jar-theme'
import { lazy, startTransition, Suspense, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate, useParams } from 'react-router'
import { useBackend } from '@/features/backend/backend-context'
import { useSessionSync } from '@/features/backend/use-session-sync'
import { StageUpLine, StageUpNotice } from '@/features/mates/components/StageUpNotice'
import { WorldIntroNarration } from '@/features/mates/components/WorldIntroNarration'
import { introPlayed, markIntroPlayed } from '@/features/mates/world-intro'
import type { EndType, MessageStreamAudioEnd } from '@/shared/api/types'
import { useMinorLimit } from '@/features/mates/minor-limit'
import { ConnectionNotice } from '@/features/mates/components/ConnectionNotice'
import { useDemo } from '@/features/demo/demo-context'
import { sessionStudySeconds } from '@/features/session/connection-time'
import { useMedia } from '@/features/media/media-context'
import { availableMates } from '@/features/mates/catalog'
import { selectLeaveQuote } from '@/features/mates/mate-contract'
import { ConnectionIdleClock } from '@/features/mates/connection-idle'
import { ConnectMateButton } from '@/features/mates/components/ConnectMateButton'
import { ConnectionPip } from '@/features/mates/components/ConnectionPip'
import { useDocumentPip } from '@/features/mates/use-document-pip'
import { useVideoPip, useVideoPipFeed } from '@/features/mates/use-video-pip'
import { VIDEO_PIP_TEXT, videoPipPlayLabel } from '@/features/mates/video-pip'
import { VideoPipDiagnostics } from '@/features/mates/components/VideoPipDiagnostics'
import { isConnectionVisible, PIP_UNSUPPORTED } from '@/features/mates/document-pip'
const AccountSettingsDialog = lazy(() => import('@/features/profile/components/AccountSettingsDialog'))
import { withParticle } from '@/shared/lib/korean'
import { appZoom, toCss } from '@/shared/lib/app-zoom'
import { talkNoteCenter } from '@/features/mates/talk-note-position'
import { CALL_STAGE_GRADIENT, mateAvatar, mateCallBackground, mateHeroPortrait, matePortrait } from '@/features/mates/artwork'
import { callStillFor } from '@/features/mates/call-stills'
import { Live2DFigure } from '@/features/live2d/components/Live2DFigure'
import { useExpressionDirector } from '@/features/live2d/use-live2d'
import { ReplyFaces } from '@/features/live2d/line-faces'
import { useNow } from '@/features/session/use-now'
import { ChatComposer } from '@/features/session/components/ChatComposer'
import { TypingMessage } from '@/features/session/components/TypingMessage'
import { Button, ButtonLink } from '@/shared/ui/Button'
import { Dialog } from '@/shared/ui/Dialog'
import { GlassDock, type GlassDockItem } from '@/shared/ui/dock/GlassDock'
import { FeedbackMessage } from '@/shared/ui/FeedbackMessage'
import { AvatarImage } from '@/shared/ui/AvatarImage'
import { AvatarIllustration } from '@/shared/ui/AvatarIllustration'
import { Icon } from '@/shared/ui/Icon'
import { AnimatedClock } from '@/shared/ui/AnimatedClock'
import { clock } from '@/shared/lib/format'
import { api, ApiError } from '@/shared/api/client'
import { deleteChatMessage } from '@/features/backend/server-api'
import { CREDIT_PRICING } from '@/features/credits/credit-utils'
import { CREDIT_GATE_COPY, NO_AUTO_OFF, advancedShort, creditAutoOff, voiceShort } from '@/features/credits/credit-gate'
import { useCreditNotice } from '@/features/credits/use-credit-notice'
import NotFoundPage from './NotFoundPage'
import '@/features/auth/login-backgrounds/desktop/desktop.css'
import '@/features/mates/mates.css'
import '@/features/mates/connections.css'
import { useConnectionPreferences } from '@/features/mates/connection-preferences-context'
import { startModeToApply } from '@/features/mates/connection-start-mode'
import { entryConnection, withConnectionCharacter } from '@/features/mates/connected-mate'
import { mateVoiceOn, mateVoicePatch, mateVoicePlayback, PIP_WINDOW_SIZE, QUICK_REPLIES, TALK_OPTIONS, voiceIntroKey } from '@/features/mates/connection-preferences'
import { SampleAudioPlayer } from '@/features/mates/sample-audio'
import { usePushToTalk } from '@/features/mates/use-push-to-talk'
import { PUSH_TO_TALK_STATUS_LABEL, PUSH_TO_TALK_TEXT } from '@/features/mates/push-to-talk'
import { resolveMateFeatures } from '@/features/mates/mate-features'
import { normalizeAffinityStage } from '@/features/mates/affinity-stages'
import { DevicePrivacyInfo } from '@/features/media/components/DevicePrivacyInfo'
import { SelfTileBody } from '@/features/mates/components/SelfTileBody'
import { useDraggableSelfTile } from '@/features/mates/use-draggable-self-tile'
import { CAMERA_BACKGROUND_FALLBACK_NOTICE } from '@/features/media/camera-backgrounds'
import { CAMERA_BACKGROUND_TOOLTIP, cameraBackgroundMenu } from '@/features/media/camera-background-menu'
import { CameraBackgroundMenu } from '@/features/media/components/CameraBackgroundMenu'
import { Brand } from '@/shared/ui/Brand'
import { CloseButton } from '@/shared/ui/CloseButton'
import { MateTap, onMate } from '@/features/mates/mate-tap'
import { MateDistraction } from '@/features/mates/mate-distraction'
import { playHangup, whenRendered, type HangupPlayback } from '@/features/mates/hangup-sequence'
import { takePickup } from '@/features/mates/pickup-sequence'
import { useChatHistory } from '@/features/mates/use-chat-history'
import { ChatHistoryStatus } from '@/features/mates/components/ChatHistoryStatus'
import { ChatLogGroups } from '@/features/mates/components/ChatLogGroups'
import { EventLineNote } from '@/features/mates/components/EventLineNote'
import { rememberCallTap } from '@/features/mates/call-tap-count'
import { CallChatMenu } from '@/features/mates/components/CallChatMenu'
import { callResetBlockedReason, clearedCallChat } from '@/features/mates/call-chat-reset'
import { addEventNote, eventLineKind, serverEventNotes, takenOverNotes, visibleEventNotes, type EventNote } from '@/features/mates/call-event-notes'
import { deleteChatLine } from '@/features/mates/chat-room'
import { CallDialogueBox } from '@/features/mates/components/CallDialogueBox'
import { CallAffinityCard } from '@/features/mates/components/CallAffinityCard'
import { affinityStart, callAffinityView } from '@/features/mates/call-affinity-live'
import { useMyMates } from '@/features/mates/use-my-mates'
import { CallMateTitle } from '@/features/mates/components/CallMateTitle'
import { callWorld, keepCallWorldStage } from '@/features/mates/call-world'
import { episodeLabel } from '@/features/mates/mate-worlds'
import { useMateWorldContent } from '@/features/mates/use-mate-worlds'
import { useMateEpisodes } from '@/features/mates/use-mate-episodes'
import { connectionBackground, connectionBackgroundName, connectionEpisode, connectionIntro, connectionOutfitCode } from '@/features/backend/adapters'
import { callIntimacy, callIntimacyStart, recallCallIntimacy, rememberCallIntimacy } from '@/features/mates/call-intimacy'
import { pickStageLine } from '@/features/mates/call-dialogue'
import { unreadArrivals } from '@/features/mates/chat-groups'
import { PixelImage, PixelRoofStrip } from '@/shared/ui/pixel/PixelFrame'
import { LineActions, MESSAGE_DELETE_COPY, MessageDeleteDialog, ReplyActions, ReportedReply } from '@/features/mates/components/ReplyActions'
import { callChatClosed, callChatNotice } from '@/features/mates/call-chat-send'
import { CREDIT_NOTICE_COPY, DAILY_LIMIT_COPY, creditShortage, dailyChatLimit, shouldNoteVoiceFallback } from '@/features/mates/credit-notice'
import { DailyLimitNotice } from '@/features/mates/components/DailyLimitNotice'
import { useVoiceReply } from '@/features/mates/use-voice-reply'
import { mateVoiceSpeech, useMateTalking, VOICE_TALK_RENEW_MS } from '@/features/mate-render/mate-talking'
import type { VoiceTurn } from '@/features/mates/voice-player'
import { voiceMayPlayNow, voiceMissing, voiceRequested, stopMateVoices, voiceStopsForListening, voiceStopsWhenHidden } from '@/features/mates/voice-reply'
import hangupHandset from '@/assets/connection/hangup-handset-3d.webp'
import hangupHandsetRed from '@/assets/connection/hangup-handset-3d-red.webp'
import { useCreditDisplay } from '@/features/attendance/use-credit-display'

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void | Promise<void>) => { finished: Promise<void> }
}


/**
 * The 「?」 note of the connection screen: what the camera and the microphone do here, what is sent where, how
 * 「카메라로 함께한 시간」 counts and what costs credits (checked against the code: vision.worker.ts runs face detection
 * on the device and only state events go to the server; the microphone is only used by 누르고 말하기 — Web Speech API).
 * Wording to be confirmed with the user and legal.
 */
function ConnectionHelpNote() {
  return (
    <div className="connection-help-note">
      <p>카메라를 켜면 이 기기 안에서 얼굴을 감지해 자리에 있는지 알아봐요. 영상은 서버로 보내거나 저장하지 않고, 자리 비움·돌아옴 같은 상태만 보내요.</p>
      <p>마이크는 「누르고 말하기」를 누르는 동안에만 써요. 그 음성은 브라우저의 음성 인식 서비스로 보내져 글자로 바뀌고, 바뀐 글자가 채팅으로 보내져요.</p>
      <p>「카메라로 함께한 시간」은 카메라에 얼굴이 보인 시간만 세요. 10초 넘게 보이지 않으면 메이트가 자리 비움으로 알아채요.</p>
      <p>크레딧은 기본 대화 0, 고급 대화 한 턴에 {CREDIT_PRICING.advanced}이에요. 메이트 음성을 켜 두면 음성으로 답한 턴마다 {CREDIT_PRICING.voice}이 더 들어요. 크레딧이 모자라면 글로만 답해요.</p>
    </div>
  )
}

/** The first-use notice of 누르고 말하기; it counts as seen once it has been on screen. */
function SttPrivacy({ onShown }: { onShown: () => void }) {
  useEffect(() => { onShown() }, [onShown])
  return <p className="connection-stt-privacy">{PUSH_TO_TALK_TEXT.privacy}</p>
}

/** A stage-up of this call, logged as a chat note where it arrived (StageUpLine). */
type StageNote = { id: string; at: number; stage: number; stageName: string }

/** Connections whose starting mode (T-7) was applied in this page load (a reload or remount keeps the call's mode). */
/** 메이트 음성 when this browser could not prepare the audio (the dock's tooltip and the call's notice). */
const VOICE_UNAVAILABLE = '이 브라우저에서는 메이트 음성을 재생할 수 없어요'
const modeAppliedFor = new Set<string>()

/** A chat line's top within the chat list's visible area (the older-page anchor), in CSS px like the list's scrollTop. */
const lineTop = (node: HTMLElement, article: HTMLElement) => (article.getBoundingClientRect().top - node.getBoundingClientRect().top) / appZoom()

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

export default function ConnectionPage() {
  const { mateId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const backend = useBackend()
  const creditDisplay = useCreditDisplay()
  // The balance is the server's summary (the chip's): it follows attendance, invitations, refunds and each reply.
  // (`backend.wallet` is a local preview's, null in production.) `null` while it is not known: nothing is decided then.
  const credits = creditDisplay.value
  // Short of credits (user decision 2026-12-02): 메이트 음성 and 고급 모드 do not stay on with a standing warning — they are
  // refused when turned on and switched off when the balance falls under them, each with a ~3 s notice (credit-gate.ts).
  const creditNotice = useCreditNotice()
  const showCreditNotice = creditNotice.show
  const { showPipSpeech, settings, updateSettings, saveStatus, flushSettings, modeConfirmed = true } = useConnectionPreferences()
  // 「말 걸기 빈도」 on the stage: a short note of what the choice means, for a moment after choosing. It sits under the
  // button that was pressed (talk-note-position.ts: that button's centre, pulled inside the window), not the group's middle.
  const [talkNote, setTalkNote] = useState<{ text: string; anchor: number } | null>(null)
  const talkNoteRef = useRef<HTMLParagraphElement>(null)
  const titlebarCenterRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!talkNote) return
    const timer = setTimeout(() => setTalkNote(null), 1500)
    return () => clearTimeout(timer)
  }, [talkNote])
  // Measured before paint: the note's own width (it depends on the wording) decides how far in it must stay.
  useLayoutEffect(() => {
    const note = talkNoteRef.current
    const bar = titlebarCenterRef.current
    if (!talkNote || !note || !bar) return
    const centre = talkNoteCenter(talkNote.anchor, note.getBoundingClientRect().width, window.innerWidth)
    note.style.left = `${toCss(centre - bar.getBoundingClientRect().left)}px`
  }, [talkNote])
  const chooseTalk = (value: (typeof TALK_OPTIONS)[number]['value'], button: HTMLElement | null) => {
    updateSettings({ talk: value })
    const text = TALK_OPTIONS.find((option) => option.value === value)?.description ?? ''
    const rect = button?.getBoundingClientRect()
    setTalkNote(text ? { text, anchor: rect ? rect.left + rect.width / 2 : window.innerWidth / 2 } : null)
  }
  const { state, dispatch } = useDemo()
  const { devices, controller, getObservation, flushFocus, behavior } = useMedia()
  // The connection belongs here when it was matched to this launch mate (DemoProvider: by id, else by server name).
  const active = state.activeSession?.mateId === mateId ? state.activeSession : null
  // While the hang-up plays, the ended session keeps the call on screen: /end clears `activeSession` on success.
  const [ending, setEnding] = useState<{ session: NonNullable<typeof active>; at: number } | null>(null)
  const [endingWait, setEndingWait] = useState(false)
  const shown = active ?? ending?.session ?? null
  // With the connection's own server mate id (the other entry of a persona listed twice): messages go to that mate.
  const mate = withConnectionCharacter(availableMates(backend.home).find(value => value.id === mateId), shown)
  const pageRef = useRef<HTMLElement>(null)
  // 세계관 도입 나레이션 (2026-12-03): 16 `intro` — only on the first connection of this mate in this scene; never 17 —
  // plays once on a black screen before her first words (WorldIntroNarration). Meanwhile her first words (the greeting
  // line), her reactions and 먼저 말 걸기, the chat input, 「누르고 말하기」 (Space is the narration's 2×) and 미니 모드 wait:
  // the call behind is inert. The connection's time and heartbeats are the server's and go on as usual.
  const startIntro = active && backend.visuals && String(backend.visuals.connectionId) === active.id ? connectionIntro(backend.visuals) : null
  const [introDoneFor, setIntroDoneFor] = useState<string | null>(null)
  const narrating = Boolean(active && startIntro && !ending && introDoneFor !== active.id && !introPlayed(active.id))
  const narratingRef = useRef(narrating)
  useLayoutEffect(() => { narratingRef.current = narrating })
  const finishIntro = useCallback((connectionId: string) => {
    markIntroPlayed(connectionId)
    setIntroDoneFor(connectionId)
    pageRef.current?.focus({ preventScroll: true })
  }, [])
  // Arriving from "공부 시작하기": the pickup overlay is still on screen; open the call screen from its line of light
  // before the first paint (the TV switching on), then let the overlay go.
  const callShown = Boolean(shown)
  useLayoutEffect(() => {
    if (callShown) takePickup()?.handoff(pageRef.current)
  }, [callShown])
  const hangup = useRef<HangupPlayback | null>(null)
  useEffect(() => () => { hangup.current?.cancel(); hangup.current = null }, [])
  const now = useNow()
  const [chatOpen, setChatOpenState] = useState(() => (typeof window !== 'undefined' ? window.innerWidth > 960 : true))
  /** 「새 메시지 ↓」's count (below); opening or closing the chat clears it. */
  const [unread, setUnread] = useState(0)
  const setChatOpen = (next: boolean | ((open: boolean) => boolean)) => {
    setChatOpenState(next)
    setUnread(0)
  }
  const stageWrapRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  // A tap on the mate (mate-tap.ts): her face for a moment, a nod and one of her scene's lines in her pre-made voice;
  // no server, no credits. The voice plays at the settings' volume and speed (T-3, T-4), like the voice sample.
  const [tapper] = useState(() => new MateTap())
  const [distraction] = useState(() => new MateDistraction())
  const [tapVoice] = useState(() => new SampleAudioPlayer())
  useEffect(() => { tapVoice.setPlayback(mateVoicePlayback(settings)) }, [tapVoice, settings])
  useEffect(() => () => tapVoice.stop(), [tapVoice])
  const [stillBounce, setStillBounce] = useState(0)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const sendingRef = useRef(false)
  // 「대화 초기화」 (47) in the chat head: the request is on its way (nothing is sent meanwhile).
  const [chatResetting, setChatResetting] = useState(false)
  const [finishing, setFinishing] = useState(false)
  // Guard against accidental refresh/tab-close during an active call.
  useEffect(() => {
    if (!active || ending || finishing) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [active, ending, finishing])
  const [finishError, setFinishError] = useState('')
  const [error, setError] = useState('')
  const [speech, setSpeech] = useState({ id: 0, at: 0, text: '' })
  // Her event lines (먼저 말 걸기 · 반응 · 쓰다듬기) kept for the chat log (call-event-notes.ts): this browser's, not the server's.
  const [eventNotes, setEventNotes] = useState<EventNote[]>([])
  const logEventLine = (connectionId: string | undefined, event: string, text: string) => {
    if (!connectionId) return
    setEventNotes(previous => {
      const at = Date.now()
      return addEventNote(previous, { id: `event:${connectionId}:${at}:${previous.length}`, at, connectionId, kind: eventLineKind(event), text })
    })
  }
  const [speakingMessages, setSpeakingMessages] = useState<ReadonlySet<string>>(new Set())
  const speaking = speakingMessages.size > 0
  /** The dialogue box is typing a line (CallDialogueBox: on while letters appear, off when a page is shown or it goes). */
  const [lineTyping, setLineTyping] = useState(false)
  /** The dialogue box's line that closed (timed out, turned past, or the user sent a line): it does not come back. */
  const [lineDone, setLineDone] = useState<string | null>(null)
  const [leaveOpen, setLeaveOpen] = useState(false)
  const [privacyOpen, setPrivacyOpen] = useState(false)
  const [privacySeen, setPrivacySeen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  /** Background pictures that failed to load: the next one in line shows (server's → the usual room → the gradient). */
  const [failedBackgrounds, setFailedBackgrounds] = useState<readonly string[]>([])
  const background = (...urls: (string | undefined)[]) => urls.find((url): url is string => Boolean(url) && !failedBackgrounds.includes(url!))
  const backgroundFailed = (url: string) => setFailedBackgrounds(list => list.includes(url) ? list : [...list, url])
  const [isFullscreen, setIsFullscreen] = useState(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false,
  )
  const pip = useDocumentPip()
  // 미니 모드(보기 전용) — Safari (no Document PiP): the call drawn into a video PiP window (docs/SAFARI_MINI_MODE.md).
  // While it is open the call counts as in sight (voice, presence), like the Document PiP window.
  // (`attachHost` apart: it is a ref callback, and the rest is read while rendering.)
  const { attachHost: videoPipHost, ...videoPip } = useVideoPip({ documentPip: pip.supported, stage: backend.live2dStage, enabled: Boolean(active) && !finishing && !ending })
  const videoPipOpen = videoPip.status === 'open'
  // The mate's voice (T-2…T-4): replies and reaction lines ask for it while 「메이트 음성」 is on — only once the user
  // turned it on (settings or the dock's button, one value: `mateVoiceOn`); never from the service tour (no credits
  // there). The volume is this browser's; the speed is the server's TTS.
  const voice = useVoiceReply({ volume: settings.volume, windows: [typeof window === 'undefined' ? null : window, pip.window] })
  const voicePlaying = voice.status === 'playing'
  // A reply (or its voice) takes over from a tap line still playing.
  useEffect(() => { if (sending || voicePlaying) tapVoice.stop() }, [tapVoice, sending, voicePlaying])
  const voiceOn = mateVoiceOn(settings)
  // Asked for (and paid) only once this browser really prepared the audio (context and graph made: use-voice-reply.ts).
  const voiceReady = voice.availability === 'ready'
  const voiceUnavailable = voice.availability === 'unavailable'
  const ttsWanted = voiceRequested({ voiceEnabled: voiceOn, practice: new URLSearchParams(location.search).has('tour'), playable: voiceReady })
  // Turned off (here, in the settings, or on another device's copy): the voice stops at once, and a voice asked for
  // before (a reaction line on its way) never plays.
  // (The reply voice and a tap's pre-made voice both: `stopVoices`.)
  const replyPlayer = voice.player
  const stopVoices = useCallback(() => stopMateVoices({ reply: replyPlayer, tap: tapVoice }), [replyPlayer, tapVoice])
  useEffect(() => { if (!voiceOn) stopVoices() }, [voiceOn, stopVoices])
  /** The first time 메이트 음성 is turned on here: a short note of what it does and costs (once per account and browser). */
  const [voiceIntro, setVoiceIntro] = useState(false)
  useEffect(() => {
    if (!voiceIntro) return
    const timer = setTimeout(() => setVoiceIntro(false), 4000)
    return () => clearTimeout(timer)
  }, [voiceIntro])
  /** The dimmed PIP button pressed in a browser without Document PiP (Safari): where PIP works, for a few seconds. */
  const [pipNote, setPipNote] = useState(false)
  useEffect(() => {
    if (!pipNote) return
    const timer = setTimeout(() => setPipNote(false), 4000)
    return () => clearTimeout(timer)
  }, [pipNote])
  const toggleVoice = () => {
    const on = !voiceOn
    // Not turned on while 20 credits are not there: the notice says why (the button stays pressable for this).
    if (on && voiceShort(credits)) { showCreditNotice(CREDIT_GATE_COPY.voiceRefused); return }
    updateSettings(mateVoicePatch(on))
    if (!on) { setVoiceIntro(false); return }
    const userId = state.profile.userId
    let seen = false
    try { seen = Boolean(userId && localStorage.getItem(voiceIntroKey(userId)) === '1') } catch { /* Show it this time. */ }
    if (seen) return
    try { if (userId) localStorage.setItem(voiceIntroKey(userId), '1') } catch { /* Shown once in this page then. */ }
    setVoiceIntro(true)
  }
  const camera = devices.camera.stream
  // 「보이는 모습」 아바타 with the camera on: the 「나」 tile shows my avatar, idling (self-tile.ts).
  const selfAvatarShown = Boolean(camera) && settings.selfView === 'avatar'
  // The 「나」 tile's virtual background (settings 「내 화면 배경」). One that cannot run goes back to 「없음」, saved,
  // with one line among the stage's notices for a few seconds.
  const [selfViewNote, setSelfViewNote] = useState(false)
  useEffect(() => {
    if (!selfViewNote) return
    const timer = setTimeout(() => setSelfViewNote(false), 5000)
    return () => clearTimeout(timer)
  }, [selfViewNote])
  // The dock's 「배경」 panel (the same value as the settings' 「내 화면 배경」). Without virtual background support the
  // choice shows behind the avatar only (SelfTileBody).
  const [backgroundOpen, setBackgroundOpen] = useState(false)
  const closeBackground = useCallback(() => setBackgroundOpen(false), [])
  // The 「나」 tile can be taken and put anywhere on the stage (pointer drag, or arrow keys on the focused tile); it rests
  // clear of the dock and the 친밀도 card, and its place is remembered in this browser (self-tile-position.ts). Its size can be
  // changed too (the bottom corners' handles, or + / − / 0 on the focused tile), remembered the same way.
  const selfTileRef = useRef<HTMLElement>(null)
  const selfTileHintId = useId()
  const advancedHintId = useId()
  const selfTileLiveRef = useRef<HTMLSpanElement>(null)
  const selfTileDrag = useDraggableSelfTile({
    stageRef,
    tileRef: selfTileRef,
    liveRef: selfTileLiveRef,
    active: callShown && Boolean(mate),
    obstacles: () => [stageRef.current?.querySelector('.connection-affinity-card'), stageWrapRef.current?.querySelector('.connection-controls')],
  })
  const selfViewFallback = useCallback(() => {
    updateSettings({ cameraBackground: 'none' })
    setSelfViewNote(true)
  }, [updateSettings])
  const busy = useRef(false)
  const mounted = useRef(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => {
    const onFullscreenChange = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange)
  }, [])
  useEffect(() => {
    if (!active) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return
      if (document.querySelector('dialog:modal') || narratingRef.current) return
      const target = event.target
      const editing = target instanceof HTMLElement &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      if (editing) return
      const key = event.code === 'KeyC' ? 'c' : event.key.toLowerCase()
      if (key === 'c') {
        event.preventDefault()
        setChatOpenState(value => !value)
        setUnread(0)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [active])
  const idle = useRef(new ConnectionIdleClock(0))
  const attemptedIdleEnd = useRef(false)
  const messageList = useRef<HTMLDivElement>(null)
  const followMessages = useRef(true)
  const seenMessages = useRef(new Set(state.messages.map(message => message.id)))
  /** Lines already here when the page opened (a reload): the dialogue box never replays them. */
  const [openingIds] = useState(() => new Set(state.messages.map(message => message.id)))
  const scrollLatest = useCallback(() => {
    if (followMessages.current && messageList.current) messageList.current.scrollTop = messageList.current.scrollHeight
  }, [])
  const reportTyping = useCallback((messageId: string, typing: boolean) => {
    setSpeakingMessages(current => {
      if (current.has(messageId) === typing) return current
      const next = new Set(current)
      if (typing) next.add(messageId)
      else next.delete(messageId)
      return next
    })
  }, [])
  const expressions = useExpressionDirector(backend.live2dStage)
  // T-10: the mate's gaze follows the mouse (the stage eases it and returns to the front when the pointer rests or
  // leaves; reduced motion keeps the face forward).
  useEffect(() => {
    const stage = backend.live2dStage
    stage?.setTracking(settings.gaze && !prefersReducedMotion())
    return () => stage?.setTracking(false)
  }, [backend.live2dStage, settings.gaze])
  // T-7: a connection starts in its start / resume response's mode; the settings' mode replaces it once confirmed (the
  // server copy was read, or the user changed it), never from an unconfirmed browser cache, and never after the toggle
  // on top was used (connection-start-mode.ts).
  useEffect(() => {
    const mode = startModeToApply({ connectionId: active?.id, applied: modeAppliedFor, confirmed: modeConfirmed, mode: settings.mode })
    if (!active || !mode) return
    modeAppliedFor.add(active.id)
    backend.setConnectionMode(mode)
  }, [active, backend, settings.mode, modeConfirmed])
  /** The toggle on top: the user's choice for this connection, kept over a settings read that arrives later. */
  const chooseMode = (mode: 'basic' | 'advanced') => {
    // 고급 needs 30 a turn: refused below it, the call stays in 기본 모드.
    if (mode === 'advanced' && advancedShort(credits)) { showCreditNotice(CREDIT_GATE_COPY.advancedRefused); return false }
    if (active) modeAppliedFor.add(active.id)
    backend.setConnectionMode(mode)
    return true
  }
  // The balance fell under what is on during the call (or a call started with it already short): switch it off, once per
  // drop (credit-gate.ts keeps what was answered while the balance stays short). The voice's off is saved like a toggle.
  const isAdvanced = backend.connectionMode === 'advanced'
  const autoOffMemory = useRef(NO_AUTO_OFF)
  useEffect(() => {
    if (!active || finishing) return
    const decision = creditAutoOff({ voiceOn, advanced: isAdvanced, balance: credits }, autoOffMemory.current)
    autoOffMemory.current = decision.memory
    if (decision.turnOffAdvanced) {
      modeAppliedFor.add(active.id)
      backend.setConnectionMode('basic')
    }
    if (decision.turnOffVoice) updateSettings(mateVoicePatch(false))
    if (decision.turnOffVoice || decision.turnOffAdvanced) {
      showCreditNotice(decision.turnOffVoice && decision.turnOffAdvanced ? CREDIT_GATE_COPY.bothOff : decision.turnOffVoice ? CREDIT_GATE_COPY.voiceOff : CREDIT_GATE_COPY.advancedOff)
    }
  }, [active, finishing, voiceOn, isAdvanced, credits, backend, updateSettings, showCreditNotice])
  // 기본 모드's daily cap used up (429 DAILY_CHAT_LIMIT): shut for 기본 모드 until `resetAt` (00:00 KST); the line that did
  // not go is kept for 「고급 모드로 계속」. Nothing is sent again by itself.
  const [dailyLimit, setDailyLimit] = useState<{ text: string; inputType: 'TEXT' | 'QUICK'; resetAt: number } | null>(null)
  useEffect(() => {
    if (!dailyLimit) return
    // `resetAt` is always ahead of now when set (dailyChatLimit), so the cap lifts from the timer.
    const timer = setTimeout(() => setDailyLimit(null), Math.min(Math.max(0, dailyLimit.resetAt - Date.now()), 2_147_483_647))
    return () => clearTimeout(timer)
  }, [dailyLimit])
  // The cap shuts 기본 모드 only (고급 모드 is not counted): the chat box, quick replies and 누르고 말하기 wait for 00:00 or 고급 모드.
  const dailyCapped = dailyLimit !== null && backend.connectionMode !== 'advanced'
  // The chat box's send waits (the call screen's and the PIP window's alike; typing goes on).
  const chatClosed = callChatClosed({ sending, speaking, finishing, resetting: chatResetting, dailyCapped })
  // 「누르고 말하기」: browser speech recognition while the mic button or Space (T-8) is held; the sentence goes out
  // as a chat message (same API and credit rule). Same rule as the chat box: not while a reply is on its way.
  const pushToTalk = usePushToTalk({
    holdToTalk: settings.holdToTalk,
    windows: [typeof window === 'undefined' ? null : window, pip.window],
    userId: state.profile.userId,
    send: (text) => send(text),
    canListen: () => !sending && !speaking && !finishing && !chatResetting && Boolean(active) && !dailyCapped && !narratingRef.current,
  })
  // The connection ending stops a press and drops what was being heard.
  const cancelTalk = pushToTalk.cancel
  useEffect(() => { if (finishing) cancelTalk() }, [finishing, cancelTalk])
  // A line typing on screen: a chat reply (also while it streams in) or the dialogue box.
  const talking = speaking || lineTyping
  // Her mouth (v2 stages; Cubism stages have no `setTalking`): only the model's talk motion, decided in one place
  // (mate-talking.ts) — her voice's span when there is a voice (from the moment it really sounds until the last piece
  // has played), else while the line types. The same stage moves into the PiP window and the tour uses this screen.
  // A tap's pre-made voice counts like a reply voice (sound, not the typing letters, decides the mouth).
  const tapStatus = useSyncExternalStore(tapVoice.subscribe, tapVoice.getSnapshot)
  // (Volume 0 is silence: nothing is heard, so the typing line decides, as with a muted reply voice.)
  const mouthVoice = mateVoiceSpeech(voice.speech, tapStatus, settings.volume <= 0)
  const mouthTalking = useMateTalking(mouthVoice, talking)
  // The stage's green frame, the name tag's 「말하는 중」 (also in the PIP window) and her mouth are this one value: they
  // come on and go off in the same moment (no frame while the voice is only on its way or after it ended mid-line).
  const voiceSpeaking = mouthVoice === 'speaking'
  useEffect(() => {
    const stage = backend.live2dStage
    stage?.setTalking?.(mouthTalking)
    return () => stage?.setTalking?.(false)
  }, [backend.live2dStage, mouthTalking])
  // A voice can run past the stage's talking cap (meant for typing left on in a hidden tab): renewed while it plays.
  useEffect(() => {
    const stage = backend.live2dStage
    if (!mouthTalking || !voiceSpeaking) return
    const renew = setInterval(() => stage?.setTalking?.(true), VOICE_TALK_RENEW_MS)
    return () => clearInterval(renew)
  }, [backend.live2dStage, mouthTalking, voiceSpeaking])
  // A reply's face lasts while she talks — the mouth's signal, plus her voice still on its way or in a long gap (no
  // mouth then, but the line is not over) — and a moment after (expression-scheduler.ts `followTalk`). Call screen,
  // PiP window (same stage) and the practice call alike.
  const faceTalking = mouthTalking || mouthVoice === 'waiting'
  useEffect(() => { expressions.setTalking(faceTalking) }, [expressions, faceTalking])
  useEffect(() => {
    const stage = backend.live2dStage
    // Cubism stages only (a v2 stage has no `setMouthSource`): the mouth follows the voice's level. Reduced motion: none.
    stage?.setMouthSource?.(prefersReducedMotion() ? null : () => voice.player.level())
    return () => stage?.setMouthSource?.(null)
  }, [backend.live2dStage, voice.player])
  // The voice stops when the user starts talking (누르고 말하기), when the call ends or is being hung up, and when the
  // tab goes out of sight with no PiP window (with PiP the call goes on there, and so does the voice).
  const listening = voiceStopsForListening(pushToTalk.snapshot.status)
  useEffect(() => { if (listening) stopVoices() }, [listening, stopVoices])
  const callLive = Boolean(active) && !finishing && !ending
  const callLiveRef = useRef(callLive)
  useLayoutEffect(() => { callLiveRef.current = callLive }, [callLive])
  useEffect(() => { if (!callLive) stopVoices() }, [callLive, stopVoices])
  const pipWindow = pip.window
  /** What a voice that arrives later (a reaction line) checks right before it plays (voice-reply.ts `voiceMayPlayNow`). */
  const voiceGate = useRef({ voiceOn, listening, pipWindow, videoPipOpen })
  useLayoutEffect(() => { voiceGate.current = { voiceOn, listening, pipWindow, videoPipOpen } }, [voiceOn, listening, pipWindow, videoPipOpen])
  useEffect(() => {
    const onVisibility = () => {
      if (voiceStopsWhenHidden({ hidden: document.hidden, pipOpen: videoPipOpen || Boolean(pipWindow && !pipWindow.closed) })) stopVoices()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [pipWindow, videoPipOpen, stopVoices])
  const cue = useCallback((input: Parameters<typeof expressions.cue>[0]) => expressions.cue(input), [expressions])
  // A reply's faces sentence by sentence (line-faces.ts): with her voice, each piece's face as it starts playing; else
  // the face of the sentence the dialogue box is typing (its `onProgress`). An old server's reply keeps one face.
  const [replyFaces] = useState(() => new ReplyFaces())
  const navigateToRecord = useCallback((recordId: string, afterHangup = false) => {
    const target = `/connections/${recordId}`
    const reduced = prefersReducedMotion()
    const doc = document as ViewTransitionDocument
    if (afterHangup) {
      // STEP 04: the darkened call screen cross-fades into the record page, which then raises the card (STEP 05).
      const state = { hangup: true }
      if (reduced || typeof doc.startViewTransition !== 'function') {
        navigate(target, { replace: true, state })
        return
      }
      const root = document.documentElement
      root.dataset.viewTransition = 'hangup'
      // A transition update keeps React from flashing the lazy route's fallback; the callback waits for the new page.
      const transition = doc.startViewTransition(async () => {
        startTransition(() => { void navigate(target, { replace: true, state }) })
        await whenRendered('.connection-record-window')
      })
      void transition.finished.finally(() => { delete root.dataset.viewTransition })
      return
    }
    const stageEl = stageWrapRef.current?.querySelector<HTMLElement>('.connection-mate')
    if (reduced || typeof doc.startViewTransition !== 'function' || !stageEl) {
      navigate(target, { replace: true })
      return
    }
    stageEl.style.viewTransitionName = 'connection-stage-to-record'
    const transition = doc.startViewTransition(() => {
      navigate(target, { replace: true })
    })
    void transition.finished.finally(() => {
      stageEl.style.viewTransitionName = ''
    })
  }, [navigate])
  const tapMate = () => {
    if (!mate || finishing) return
    // Not while a reply is on its way, typing in the chat, a line is typing in her bubble (it would be cut off), or her
    // reply voice is playing. The lines are the connection's scene's (16 `episode`).
    const reaction = tapper.tap(mate.id, scene?.episode ?? null, sending || talking || voicePlaying)
    if (!reaction) return
    const reduced = prefersReducedMotion()
    const stage = backend.live2dStage
    if (stage) {
      cue({ characterId: Number(mate.characterId), expression: { file: reaction.face }, event: 'TAP', stage: 'notice' })
      if (!reduced) stage.nudge?.()
    } else if (!reduced) {
      setStillBounce((value) => value + 1)
    }
    setSpeech((previous) => ({ id: previous.id + 1, at: Date.now(), text: reaction.line }))
    logEventLine(active?.id, 'TAP', reaction.line)
    // The record after the hang-up says how many times (call-tap-count.ts: this tab's own count).
    rememberCallTap(active?.id)
    if (reaction.audio) void tapVoice.play(reaction.audio)
  }
  // The stage no longer changes its layout on a click (user decision): a click on the mate herself is a tap.
  const onStageClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as Element
    // The dialogue box (shows / turns its page) and any control keep their own click.
    if (target.closest('button, a, input, textarea, select, .call-dialogue-slot')) return
    const section = target.closest('.connection-mate')
    if (!section || !onMate(section.getBoundingClientRect(), event.clientX, event.clientY)) return
    tapMate()
  }
  const onStagePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const section = (event.target as Element).closest('.connection-mate')
    const over = Boolean(section && !(event.target as Element).closest('button, a, .call-dialogue-slot') && onMate(section.getBoundingClientRect(), event.clientX, event.clientY))
    event.currentTarget.toggleAttribute('data-over-mate', over)
  }
  const serverEnded = useCallback(() => {
    if (!mounted.current || !active || !state.profile.userId) return
    flushFocus()
    if (!backend.acknowledgeEndedSession(active.id, state.profile.userId)) return
    controller.stop()
    pip.close()
    navigateToRecord(active.id)
  }, [active, state.profile.userId, flushFocus, backend, controller, pip, navigateToRecord])
  const sync = useSessionSync({
    // Her voice still playing counts as talking: a reaction line waits for it instead of cutting it off.
    active, userId: state.profile.userId, getObservation, camera: !!camera, busy: sending || speaking || voicePlaying || narrating, talk: settings.talk, tts: ttsWanted,
    voiceTicket: () => voice.player.ticket(),
    // 「먼저 말 걸기」 (idle-talk.ts): quiet counts from the end of the last talk; the event line typing, the user's voice
    // and the hang-up also hold it.
    idleTalk: true,
    holdIdleTalk: lineTyping || finishing || narrating || (pushToTalk.snapshot.status !== 'idle' && pushToTalk.snapshot.status !== 'unsent'),
    onExpression: cue,
    onReaction: (result, event, voiceTicket) => {
      const reply = result.characters?.find(value => String(value.characterId) === mate?.characterId)
      const content = reply?.content
      if (content) {
        setSpeech(previous => ({ id: previous.id + 1, at: Date.now(), text: content }))
        logEventLine(active?.id, event, content)
      }
      // 19 `audioBase64`: the line's voice (asked with `tts`, made when the setting is on and credits cover it). It came
      // seconds after it was asked for: it plays only if the call still wants a voice now, and is dropped when the voice
      // was stopped since (its ticket is from before that).
      const gate = voiceGate.current
      if (content && reply?.audioBase64 && voiceMayPlayNow({
        voiceOn: gate.voiceOn, listening: gate.listening, callLive: callLiveRef.current,
        hidden: document.hidden, pipOpen: gate.videoPipOpen || Boolean(gate.pipWindow && !gate.pipWindow.closed),
      })) voice.player.play(reply.audioBase64, voiceTicket)
      if (reply?.characterId) cue({ characterId: reply.characterId, expression: reply.expression, event, stage: 'speech', text: reply.content })
    },
    // A server-side end during the hang-up is the same ending; the sequence already navigates.
    onEnded: () => { if (!hangup.current) serverEnded() },
  })
  // Local MediaPipe distraction detection (headTurn · drowsy · phone · away · yawn → mate reminds user to focus).
  const activeConnectionId = active?.id
  useEffect(() => {
    distraction.reset()
  }, [activeConnectionId, distraction])
  const distractionGate = useRef({
    active,
    mate,
    camera: Boolean(camera),
    talk: settings.talk,
    busy: false,
    stage: backend.live2dStage,
    cue,
  })
  useLayoutEffect(() => {
    const pttActive = pushToTalk.snapshot.status !== 'idle' && pushToTalk.snapshot.status !== 'unsent'
    distractionGate.current = {
      active,
      mate,
      camera: Boolean(camera),
      talk: settings.talk,
      busy: sending || talking || voicePlaying || finishing || Boolean(ending) || pttActive || narratingRef.current,
      stage: backend.live2dStage,
      cue,
    }
  })
  useEffect(() => {
    return behavior.onChange((change) => {
      const current = distractionGate.current
      if (!current.active || !current.mate || !current.camera || !isConnectionVisible()) return
      if (current.active.phase !== 'study' || current.active.runningSince === null) return
      const reaction = distraction.react({
        mateId: current.mate.id,
        started: change.started,
        talk: current.talk,
        busy: current.busy,
        now: change.at,
      })
      if (!reaction) return
      const reduced = prefersReducedMotion()
      if (current.stage) {
        current.cue({
          characterId: Number(current.mate.characterId),
          expression: { file: reaction.face },
          event: reaction.event,
          stage: 'speech',
          text: reaction.line,
        })
        if (!reduced) current.stage.nudge?.()
      } else if (!reduced) {
        setStillBounce((value) => value + 1)
      }
      setSpeech((previous) => ({ id: previous.id + 1, at: Date.now(), text: reaction.line }))
      logEventLine(current.active.id, reaction.event, reaction.line)
    })
  }, [behavior, distraction])
  const localMessages = state.messages.filter(message => message.characterId === mate?.characterId && /^\d+$/.test(message.sessionId))
  // The dialogue box (C1 「대사창」): her newest line of this call — a reply (typing in as it streams) or an event line
  // (반응·먼저 말 걸기·탭) — until it closes; nothing while hanging up. Event lines are in the chat log too (call-event-notes.ts), so
  // the box has a line read only while the chat (the log) is closed — a reply once it is complete.
  const liveReply = active ? localMessages.findLast(message => message.sender === 'character' && message.sessionId === active.id && !openingIds.has(message.id)) : undefined
  const stageLine = ending ? null : pickStageLine([
    liveReply ? { key: liveReply.id, text: liveReply.text, at: liveReply.createdAt ?? 0 } : null,
    speech.text ? { key: `event:${speech.id}`, text: speech.text, at: speech.at } : null,
  ], lineDone)
  // An event line is in the open chat log now (the log's live region reads it), so the box reads it only while the chat is closed.
  const stageLineRead = !stageLine ? '' : stageLine.key !== liveReply?.id ? (chatOpen ? '' : stageLine.text) : !chatOpen && liveReply.delivery !== 'pending' ? stageLine.text : ''
  // 32: the server's history in the chat; the running connection's lines stay this browser's (use-chat-history.ts).
  const chat = useChatHistory({
    userId: state.profile.userId, characterId: mate?.characterId, open: chatOpen && Boolean(shown), local: localMessages, activeConnectionId: active?.id ?? null,
    hasConversation: mate ? backend.mateDetails[mate.id]?.hasConversation : undefined,
  })
  // The lines she said first (32 `trigger`: the greeting, quiet talk, away, back) are the log's side bubbles, kept for every
  // connection and after a reload; the rest are the conversation. This call's own lines of those kinds (put in the log the
  // moment they arrive) give way to the server's once it holds them (call-event-notes.ts); a tap is this browser's only.
  const serverLines = serverEventNotes(chat.messages)
  const messages = chat.messages.filter(message => !message.trigger)
  const eventLines = [...serverLines, ...visibleEventNotes(eventNotes, active?.id, serverLines)]
  // 「지우기」 (55) of a line with a server id: a confirmation, the line out at once, the focus back to the log, and a word for a screen reader.
  const [pendingDelete, setPendingDelete] = useState<{ id: string; messageId: string; note?: EventNote } | null>(null)
  const [deleteStatus, setDeleteStatus] = useState('')
  const [resetStatus, setResetStatus] = useState('')
  // The status line is said once; it goes after a moment so a second reset says it again.
  useEffect(() => {
    if (!resetStatus) return
    const timer = setTimeout(() => setResetStatus(''), 4000)
    return () => clearTimeout(timer)
  }, [resetStatus])
  const afterChatReset = (announcement: string) => {
    // The app's messages, the connection cache and the 32 history went with 47 (`resetMateConversation`); the page's own lines go here.
    const cleared = clearedCallChat(speech)
    setEventNotes(cleared.eventNotes)
    setSpeech(cleared.speech)
    setLineDone(null)
    setDeleteStatus('')
    setPendingDelete(null)
    setUnread(0)
    followMessages.current = true
    setResetStatus(announcement)
  }
  const askDelete = (line: { id: string; messageId?: string }, note?: EventNote) => { if (line.messageId) setPendingDelete({ id: line.id, messageId: line.messageId, note }) }
  const confirmDelete = () => {
    const target = pendingDelete
    setPendingDelete(null)
    if (!target || !mate || state.profile.userId === undefined) return
    const characterId = mate.characterId
    setDeleteStatus('')
    setError('')
    // Her live copy of a deleted server line goes too (it would show again in its place); a failed delete shows it back with the server's.
    if (target.note) {
      const taken = new Set(takenOverNotes(eventNotes, target.note))
      if (taken.size) setEventNotes(previous => previous.filter(note => !taken.has(note.id)))
    }
    const outcome = deleteChatLine(state.profile.userId, characterId, target, messageId => deleteChatMessage(api, Number(characterId), messageId),
      id => dispatch({ type: 'MESSAGE_REMOVE', id }))
    // The line is out already (the first thing it does): the focus goes to the log, where the delete button was.
    requestAnimationFrame(() => {
      const log = messageList.current
      if (!log) return
      if (!log.hasAttribute('tabindex')) log.setAttribute('tabindex', '-1')
      log.focus({ preventScroll: true })
    })
    void outcome.then(result => {
      if (result === 'failed') { setError(MESSAGE_DELETE_COPY.failed); setDeleteStatus(MESSAGE_DELETE_COPY.failed) } else setDeleteStatus(MESSAGE_DELETE_COPY.done)
    })
  }
  // 21 `stageUp` arriving during this call: one chat note per stage, at the time it came (the log shows it in order).
  const [stageNotes, setStageNotes] = useState<StageNote[]>([])
  const reachedNow = active && sync.stageUp ? normalizeAffinityStage(sync.stageUp.stage, sync.stageUp.stageName) : null
  const reachedId = active && reachedNow ? `stage:${active.id}:${reachedNow.stage}` : null
  if (reachedId && reachedNow && !stageNotes.some(note => note.id === reachedId)) {
    setStageNotes([...stageNotes, { id: reachedId, at: now, stage: reachedNow.stage, stageName: reachedNow.stageName }])
  }
  const callNotes = active ? stageNotes.filter(note => note.id.startsWith(`stage:${active.id}:`)) : []
  // The card's short emphasis for a few seconds after a stage went up in this call (a remembered stage after a reload gets none).
  const lastStageNote = callNotes.at(-1)
  const stageLeveled = Boolean(lastStageNote && now - lastStageNote.at < 2400)
  // The titlebar's intimacy chip (친밀도 1–5, call-intimacy.ts): this connection's 16 `relation`, raised by a 21
  // `stageUp` at once (the same stage as the log's line and the stage's card). 20 / 28 `affinity` (호감도) is not used.
  // 17 resume has no relation: the stage this tab last showed for the connection (session storage) keeps the chip.
  const visuals = backend.visuals
  // 16 `greeting.line` (her first words, when the server writes one): in the log at once, taken over by the server's line later.
  const greetingLogged = useRef(new Set<string>())
  useEffect(() => {
    // After the world's narration, when there is one.
    if (!active || narrating || !visuals || String(visuals.connectionId) !== active.id || !('greeting' in visuals)) return
    const line = visuals.greeting?.line?.trim()
    if (!line || greetingLogged.current.has(active.id)) return
    greetingLogged.current.add(active.id)
    const at = Date.now(), connectionId = active.id
    setEventNotes(previous => addEventNote(previous, { id: `event:${connectionId}:${at}:greeting`, at, connectionId, kind: 'greeting', text: line }))
  }, [active, visuals, narrating])
  const startRelation = active && visuals && 'relation' in visuals && String(visuals.connectionId) === active.id ? visuals.relation : null
  const settledMates = useMyMates()
  const settledRelation = mate ? settledMates.byMate.get(mate.id)?.relation : undefined
  // No 16 relation (a 17 resume in a new tab) and nothing remembered: this mate's 37 relation is the base (a stageUp still wins).
  const liveIntimacy = active ? callIntimacy(callIntimacyStart(startRelation, settledRelation), sync.stageUp) : null
  const relation = active ? callIntimacy(liveIntimacy, recallCallIntimacy(active.id)) : null
  const relationStage = relation?.stage ?? 0
  const relationName = relation?.stageName
  // The 친밀도 card (call-affinity-live.ts): the value 37 last settled for this mate plus the time this connection has
  // earned since (`sync.connectedSeconds`: the whole connection time, camera or not, what the server's affinity counts), held at 100% until 21 `stageUp`.
  const affinityBase = affinityStart({ settled: settledRelation, callStartStage: startRelation?.stage, loaded: settledMates.status === 'ready' || settledMates.data !== null })
  // A first connection resumed in a new tab has no relation yet: the card counts from the stage-1 base (callAffinityView).
  const affinityView = callAffinityView({ connected: Boolean(active), relation, base: affinityBase, earnedSeconds: sync.connectedSeconds })
  // Its names: this call's stage name when it is the confirmed stage, else the table's (a stage reached by the estimate).
  const affinityStage = affinityView
    ? normalizeAffinityStage(
        affinityView.stage,
        affinityView.stage === relation?.stage ? relation?.stageName : undefined,
        affinityView.stage === normalizeAffinityStage(settledRelation?.stage, settledRelation?.stageName)?.stage ? settledRelation?.nextStageName : undefined,
      ) ?? { stage: affinityView.stage, stageName: relation?.stageName ?? '', nextStageName: null }
    : { stage: 0, stageName: '', nextStageName: null }
  // The connection's scene (2026-11-29): the server picks the episode at 16 and keeps it to the end; 16 · 17 send its
  // background (a code in `backgrounds[]`). Kept for the connection on screen through the hang-up (/end clears
  // `visuals`), so the room does not change under the ending call. None (an older server): the usual room and the
  // stage's world, as before. 20 · 28 `background` is never read (null for a mate whose episode has one). `outfit` is what
  // the live model wears (16 · 17 `outfit.code`, DemoProvider `setOutfit`), for the stills that stand in for it.
  const liveScene = shown && visuals && String(visuals.connectionId) === shown.id
    ? { id: shown.id, background: connectionBackground(visuals), place: connectionBackgroundName(visuals), episode: connectionEpisode(visuals), outfit: connectionOutfitCode(visuals) ?? null }
    : null
  const [keptScene, setKeptScene] = useState<typeof liveScene>(null)
  if (liveScene && (keptScene?.id !== liveScene.id || keptScene.background !== liveScene.background || keptScene.place !== liveScene.place || keptScene.episode !== liveScene.episode || keptScene.outfit !== liveScene.outfit)) {
    setKeptScene(liveScene)
  }
  const scene = liveScene ?? (keptScene && keptScene.id === shown?.id ? keptScene : null)
  // The titlebar's world chip (call-world.ts): the server's episode, named with 50's content (the local mock's examples
  // in development); without a server episode, the newest world the stage the call started with has opened. A 21
  // stageUp's `unlocked` is not read here any more (2026-12-03: a world opened during the call is the next call's).
  const worldsOn = resolveMateFeatures(import.meta.env.DEV, null).world
  const worldSamples = useMateWorldContent({ enabled: worldsOn, mateId: mate?.id, mateName: mate?.name, mateImage: mate?.image })
  const episodes = useMateEpisodes({ enabled: worldsOn, mateId: mate?.characterId })
  // The fallback (no server episode) follows the stage the call started with, kept for the connection: a 21 stageUp
  // never moves the chip into the new world during the call (2026-12-03: the new world is the next call's).
  const [worldStage, setWorldStage] = useState<{ id: string; stage: number } | null>(null)
  const keptWorldStage = keepCallWorldStage(worldStage, shown?.id, relation?.stage)
  if (keptWorldStage !== worldStage) setWorldStage(keptWorldStage)
  const headerWorld = worldsOn
    ? callWorld({
        episode: scene?.episode, place: scene?.place, stage: keptWorldStage?.id === shown?.id ? keptWorldStage?.stage : undefined,
        content: episodes ?? worldSamples ?? [],
      })
    : null
  const activeId = active?.id
  useEffect(() => {
    if (activeId && relationStage && relationName) rememberCallIntimacy(activeId, { stage: relationStage, stageName: relationName })
  }, [activeId, relationStage, relationName])
  /**
   * Reached the top of the chat: the older page. The first line in view stays where it was when the page lands (lines
   * can land above it and, out of order, below it). Lines are found by `article[data-message-id]` (ChatLogGroups puts
   * them in runs); the offset is measured against the list's own top.
   */
  const olderAnchor = useRef<{ id: string; offset: number } | null>(null)
  const loadOlderMessages = async () => {
    const node = messageList.current
    if (!node || olderAnchor.current) return
    const article = [...node.querySelectorAll<HTMLElement>('article[data-message-id]')].find(value => lineTop(node, value) + value.offsetHeight > 0)
    const id = article?.dataset.messageId
    if (article && id) olderAnchor.current = { id, offset: lineTop(node, article) }
    await chat.loadOlder()
    // The page lands in a render after this; the layout effect below uses the anchor, this frame drops a leftover.
    requestAnimationFrame(() => { olderAnchor.current = null })
  }
  const firstMessageId = messages[0]?.id
  useLayoutEffect(() => {
    const node = messageList.current, anchor = olderAnchor.current
    if (!node || !anchor) return
    olderAnchor.current = null
    const article = [...node.querySelectorAll<HTMLElement>('article[data-message-id]')].find(value => value.dataset.messageId === anchor.id)
    if (article) node.scrollTop += lineTop(node, article) - anchor.offset
  }, [firstMessageId]) // only when lines land above
  /** 「새 메시지 ↓」: her lines that arrived while the chat was scrolled up (chat-groups.ts `unreadArrivals`). */
  const lastMessageId = messages.at(-1)?.id
  const seenLastId = useRef(lastMessageId)
  useEffect(() => {
    const previous = seenLastId.current
    seenLastId.current = lastMessageId
    const arrived = chatOpen ? unreadArrivals(messages, previous, followMessages.current) : 0
    if (arrived) setUnread(count => count + arrived)
  }, [lastMessageId]) // eslint-disable-line react-hooks/exhaustive-deps -- only when a line lands at the end
  const jumpToLatest = () => {
    const node = messageList.current
    followMessages.current = true
    setUnread(0)
    node?.scrollTo({ top: node.scrollHeight, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }
  const [voiceNote, setVoiceNote] = useState<'none' | 'shown' | 'done'>('none')
  // A voiced reply (`done.voice` true) whose voice never came (voice-reply.ts `voiceMissing`): said once a call too.
  const [voiceMissingNote, setVoiceMissingNote] = useState<'none' | 'shown' | 'done'>('none')
  const lastText = messages.at(-1)?.text
  const latestReply = messages.findLast(message => message.sender === 'character')
  useEffect(scrollLatest, [messages.length, eventLines.length, lastText, chatOpen, scrollLatest])
  useEffect(() => {
    const input = () => { idle.current.input(Date.now()); attemptedIdleEnd.current = false }
    const surfaces = pip.window ? [window, pip.window] : [window]
    for (const surface of surfaces) for (const type of ['pointerdown', 'keydown', 'wheel'] as const) surface.addEventListener(type, input, { passive: true })
    return () => { for (const surface of surfaces) for (const type of ['pointerdown', 'keydown', 'wheel'] as const) surface.removeEventListener(type, input) }
  }, [pip.window])
  const finish = useCallback(async (confirmed = false, endType: EndType = 'NORMAL') => {
    if (busy.current || !active) return
    busy.current = true
    setFinishing(true)
    setFinishError('')
    // The end request starts right away; the hang-up motion plays alongside it and never delays it.
    // An unknown presence baseline without confirmation is refused at once, so it gets no motion.
    const root = pageRef.current
    const playback = root && (confirmed || active.presenceKnown !== false) ? playHangup(root, prefersReducedMotion()) : null
    if (playback) {
      hangup.current = playback
      setEnding({ session: active, at: Date.now() })
      setLeaveOpen(false)
      void import('./ConnectionRecordPage')
    }
    let recorded = false
    // If the record is still on its way when the motion ends, say so instead of sitting on a dark screen.
    void playback?.finished.then(done => { if (done && !recorded && mounted.current) setEndingWait(true) })
    try {
      flushFocus()
      const record = await backend.finishSession({ acceptUnknownPresence: confirmed, endType })
      recorded = true
      if (!mounted.current) return
      controller.stop()
      if (playback && !(await playback.finished)) return
      if (mounted.current) navigateToRecord(record.id, Boolean(playback))
    } catch (reason) {
      if (playback) {
        playback.cancel()
        hangup.current = null
        if (mounted.current) { setEnding(null); setEndingWait(false) }
      }
      if (!mounted.current) return
      if (reason instanceof ApiError && reason.code === 'CONNECTION_ENDED') serverEnded()
      else { setFinishError(reason instanceof Error ? reason.message : '요청을 처리하지 못했어요.'); setLeaveOpen(true) }
    }
    finally { busy.current = false; if (mounted.current) setFinishing(false) }
  }, [active, backend, controller, flushFocus, navigateToRecord, setLeaveOpen, serverEnded])
  useEffect(() => {
    if (!active || finishing) return
    const observation = getObservation()
    const presence = observation && performance.now() - observation.at <= 1500 ? observation.faceCount > 0 ? 'present' : 'absent' : 'unknown'
    const remaining = idle.current.remaining(now, !!camera, presence)
    if (remaining <= 0 && !attemptedIdleEnd.current) {
      attemptedIdleEnd.current = true
      void finish(false, 'AUTO_AWAY')
    }
  }, [now, camera, getObservation, active, finishing, finish])
  useMinorLimit({ connectionId: active?.id ?? null, deadline: sync.minorDeadline, now, busy: finishing || Boolean(ending), endConnection: () => void finish(false, 'MINOR_LIMIT') })
  async function send(text: string, inputType: 'TEXT' | 'QUICK' = 'TEXT'): Promise<boolean> {
    const result = await sendTurn(text, inputType)
    if (result !== 'advanced-short') return result
    // The server refused a 고급 turn for credits (409 CREDIT_INSUFFICIENT, nothing saved): back to 기본 모드 for good, a
    // short notice, and the same line goes again there — `sendMessage` keeps the failed line's `requestId`, so it is the
    // same request, not a second one. Not when 기본 모드 is shut for today (DAILY_CHAT_LIMIT): its notice says so, and
    // the line waits in the box.
    if (!mounted.current) return false
    chooseMode('basic')
    showCreditNotice(CREDIT_GATE_COPY.advancedOff)
    if (dailyLimit) return false
    return sendTurn(text, inputType).then(next => next === true)
  }
  /** One turn: `true` sent, `false` not sent, `'advanced-short'` refused for credits in 고급 모드 (resent by `send`). */
  async function sendTurn(text: string, inputType: 'TEXT' | 'QUICK'): Promise<boolean | 'advanced-short'> {
    const trimmed = text.trim()
    if (!mate || sending || sendingRef.current || speaking || finishing || chatResetting || !trimmed) return false
    if (trimmed.length > 300) {
      setError('메시지는 1~300자로 입력해 주세요.')
      return false
    }
    sendingRef.current = true
    followMessages.current = true
    setUnread(0)
    sync.cancelReaction()
    // Her line on the stage gives way to 「답장 준비 중」 (the dialogue box's waiting state).
    if (stageLine) setLineDone(stageLine.key)
    setSending(true)
    setError('')
    // A new reply is on its way: the voice before it stops, and this reply's voice (if asked) starts as it arrives.
    const tts = ttsWanted
    let turn: VoiceTurn | null = null
    const characterId = Number(mate.characterId)
    const faces = replyFaces.begin((expression, line) => cue({ characterId, expression, event: 'MESSAGE', stage: 'speech', text: line }))
    if (tts) turn = voice.player.begin(faces.piece)
    else voice.player.stop()
    // Whether this turn's voice came at all: judged once the reply is in (`done.voice`) and the voice is over.
    let pieces = 0
    let voiceEnd: MessageStreamAudioEnd | null | undefined
    let doneVoice: boolean | undefined
    const noteMissingVoice = () => {
      if (!mounted.current || !voiceMissing({ requestedVoice: tts, doneVoice, end: voiceEnd, pieces })) return
      setVoiceMissingNote(current => (current === 'none' ? 'shown' : current))
    }
    try {
      // Ensure server-side voiceEnabled/voiceSpeed (PATCH /me/settings) is persisted before requesting TTS.
      if (tts && flushSettings) await flushSettings()
      const result = await backend.sendMessage(mate.characterId, text, inputType, {
        tts,
        onAudio: audio => { if (audio?.data) pieces++; turn?.push(audio) },
        onAudioEnd: end => { voiceEnd = end; turn?.end(end); noteMissingVoice(); faces.voiceEnded(pieces) },
        onClose: () => { if (voiceEnd === undefined) voiceEnd = null; turn?.end(null); noteMissingVoice(); faces.voiceEnded(pieces) },
      })
      if (!mounted.current) return false
      // A reply in 기본 모드 means the cap is not reached (a 고급 모드 one says nothing about it).
      if (result.mode !== 'ADVANCED') setDailyLimit(null)
      doneVoice = result.voice
      noteMissingVoice()
      // Asked for voice but it came as text (credits short): said once (only when settings save didn't fail).
      if (saveStatus !== 'error' && shouldNoteVoiceFallback({ requestedVoice: tts, voice: result.voice, noted: voiceNote !== 'none' })) setVoiceNote('shown')
      if (result.characterId) faces.done(result)
      // The box empties when a typed line goes (sendTyped); a line sent another way (누르고 말하기, a quick reply, the
      // credit notice's retry) clears it only if the box still holds that very line.
      setDraft(current => (current === text ? '' : current))
      return true
    } catch (reason) {
      if (voiceEnd === undefined) {
        voiceEnd = null
        turn?.end(null)
        faces.voiceEnded(pieces)
      }
      let advancedShortLine = false
      if (mounted.current) {
        const short = creditShortage(reason)
        const capped = dailyChatLimit(reason)
        if (reason instanceof ApiError && reason.code === 'CONNECTION_ENDED') serverEnded()
        else if (capped) setDailyLimit({ text, inputType, resetAt: capped.resetAt })
        else if (short) advancedShortLine = true
        else setError(reason instanceof Error ? reason.message : '요청을 처리하지 못했어요.')
      }
      return advancedShortLine ? 'advanced-short' : false
    }
    finally {
      sendingRef.current = false
      if (mounted.current) setSending(false)
    }
  }
  /** The chat box's send: the box empties at once (typing goes on while her reply is on its way) and gets the line back if it did not go. */
  async function sendTyped(text: string) {
    setDraft('')
    const sent = await send(text)
    if (!sent && mounted.current) setDraft(current => current || text)
    return sent
  }
  function toggleCamera() {
    if (camera) { flushFocus(); controller.stop('camera') }
    else if (!privacySeen) setPrivacyOpen(true)
    else void controller.request('camera')
  }
  function toggleFullscreen() {
    if (typeof document === 'undefined') return
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {})
    } else {
      void document.documentElement.requestFullscreen?.().catch(() => {})
    }
  }
  // What 미니 모드(보기 전용) draws — the Document PiP's parts (her line as it shows it, 친밀도 when the call shows it,
  // what the user is saying) — and what its ⏯ does (video-pip.ts; Safari sends nothing for ±10 on a live stream).
  const talkStatus = pushToTalk.snapshot.status
  // The window's ⏯ is 말하기 where speech recognition is there (user decision 2026-12-01; her voice only in the tab).
  const talkFromPip = pushToTalk.supported && !finishing
  // Near the dock (pointer or focus): 미니 모드(보기 전용) gets its stream ready, since a video needs frames before PiP can
  // open; leaving it lets an unused warm-up go after a while.
  const { available: videoPipAvailable, warm: warmVideoPip, cool: coolVideoPip } = videoPip
  const dockShown = Boolean(shown)
  useEffect(() => {
    const dock = stageWrapRef.current?.querySelector<HTMLElement>('.connection-controls')
    if (!videoPipAvailable || !dock) return
    dock.addEventListener('pointermove', warmVideoPip, { passive: true })
    dock.addEventListener('focusin', warmVideoPip)
    dock.addEventListener('pointerleave', coolVideoPip)
    dock.addEventListener('focusout', coolVideoPip)
    return () => {
      dock.removeEventListener('pointermove', warmVideoPip)
      dock.removeEventListener('focusin', warmVideoPip)
      dock.removeEventListener('pointerleave', coolVideoPip)
      dock.removeEventListener('focusout', coolVideoPip)
    }
  }, [videoPipAvailable, warmVideoPip, coolVideoPip, dockShown])
  useVideoPipFeed(videoPip, {
    scene: {
      mateName: mate?.name ?? '',
      episode: headerWorld ? episodeLabel(headerWorld.episode) : null,
      affinity: resolveMateFeatures(import.meta.env.DEV, null).affinity && affinityView
        ? { stageName: affinityStage.stageName, ratio: affinityView.top ? 1 : affinityView.ratio }
        : null,
      line: showPipSpeech ? (latestReply && (latestReply.createdAt ?? 0) >= speech.at ? latestReply.text : speech.text) : undefined,
      waiting: showPipSpeech && sending && !ending,
      speaking: mouthTalking,
      voiceOn,
      accent: mate ? capsuleJarTheme(mate.id, mate.name).tintHalfShade : undefined,
      talk: talkStatus !== 'idle'
        ? { label: PUSH_TO_TALK_STATUS_LABEL[talkStatus], text: pushToTalk.snapshot.text || (talkStatus === 'listening' ? '말해 보세요…' : ''), tone: talkStatus === 'unsent' ? 'error' : 'info' }
        : pushToTalk.snapshot.notice ? { label: '말하기', text: pushToTalk.snapshot.notice, tone: pushToTalk.snapshot.noticeTone } : null,
      hints: { play: videoPipPlayLabel(talkFromPip) },
    },
    time: at => clock(sessionStudySeconds(shown, ending?.at ?? at)),
    background: background(scene?.background, mate ? mateCallBackground(mate.id).landscape : undefined),
    still: (mate && callStillFor(mate.id, scene?.outfit, matePortrait(mate.id, mate.image))) ?? '',
    title: mate?.name ?? 'CAPSULE',
    artist: '연결 중 · CAPSULE',
    // ⏯ as play/pause: ⏸ shown while not listening (press to talk), ▶ while listening (press to send).
    playing: talkFromPip ? talkStatus !== 'listening' : voiceOn,
    handlers: {
      setVoice: on => { if (on !== voiceOn) toggleVoice() },
      // ⏯ = 말하기: press once to listen, once more to send — from the window, no page gesture (Safari to confirm, docs).
      toggleTalk: talkFromPip
        ? () => { if (talkStatus === 'listening') pushToTalk.release('videopip'); else pushToTalk.press('videopip', null) }
        : undefined,
    },
  })
  if (!mate) return <NotFoundPage />
  // Before the call: the usual room. In the call: the server's episode background, else the usual room.
  const entryBackground = background(mateCallBackground(mate.id).portrait)
  const callBackground = background(scene?.background, mateCallBackground(mate.id).landscape)
  // The mate's still on the call screen (the model in PiP, or no model): this connection's outfit, as the model wears it.
  const callStill = callStillFor(mate.id, scene?.outfit, matePortrait(mate.id, mate.image))
  if (!shown) {
    const heroSrc = mateHeroPortrait(mate.id, mate.image)
    // A connection already running: 「다시 연결할까요?」 only when it is this mate's; another mate's is named, with its call.
    const elsewhere = entryConnection(mate, { session: state.activeSession, summary: backend.activeSummary }, availableMates(backend.home))
    const resume = elsewhere.kind === 'resume'
    return (
      <main id="main-content" tabIndex={-1} className="connection-entry focus:outline-none">
        <section className="connection-entry-window desktop-window desktop-window--active" aria-labelledby="connection-entry-title">
          <header className="desktop-window-titlebar mate-window-titlebar-static">
            <div className="desktop-window-title-left">
              <span className="desktop-mate-title">
                <span className="desktop-mate-dot" aria-hidden="true" />
                <span>{mate.name} · 연결 준비 중</span>
              </span>
            </div>
            <div className="desktop-window-title-right">
              <div className="desktop-window-controls" aria-hidden="true">
                <span className="desktop-window-dot" />
                <span className="desktop-window-dot" />
                <span className="desktop-window-dot" />
              </div>
            </div>
          </header>
          <div className="connection-entry-stage" style={{ background: CALL_STAGE_GRADIENT }}>
            {entryBackground && (
              <img
                key={entryBackground}
                src={entryBackground}
                alt=""
                aria-hidden="true"
                className="desktop-mate-bg-img"
                draggable={false}
                onError={() => backgroundFailed(entryBackground)}
              />
            )}
            {heroSrc && (
              <div className="connection-entry-portrait">
                <img src={heroSrc} width={760} height={900} alt={mate.name} draggable={false} />
              </div>
            )}
          </div>
          <div className="connection-entry-body">
            <h1 id="connection-entry-title">{resume ? `${withParticle(mate.name, '과', '와')} 다시 연결할까요?` : mate.name}</h1>
            {resume && <p className="connection-entry-sub">하던 대화를 이어서 해요.</p>}
            {elsewhere.kind === 'other' ? (
              <>
                <p className="connection-entry-sub" role="status">
                  {elsewhere.name ? `지금 ${withParticle(elsewhere.name, '과', '와')} 연결 중이에요.` : '지금 다른 메이트와 연결 중이에요.'} 그 연결을 먼저 마쳐 주세요.
                </p>
                {elsewhere.mate && (
                  <ButtonLink to={`/connect/${elsewhere.mate.id}`}>{`${withParticle(elsewhere.mate.name, '과', '와')}의 연결로 가기`}</ButtonLink>
                )}
              </>
            ) : (
              <ConnectMateButton
                mate={mate}
                label={resume ? '다시 연결하기' : '연결하기'}
                errorPlacement="above"
              />
            )}
            <ButtonLink to="/" variant="ghost" size="sm">홈으로</ButtonLink>
          </div>
        </section>
      </main>
    )
  }

  // The affinity chip follows the affinity feature; with no server stage it shows 「—」 and no lit steps.
  const mateFeatures = resolveMateFeatures(import.meta.env.DEV, null)
  const showAffinity = mateFeatures.affinity
  const mateFace = mateAvatar(mate.id, mate.image)
  // The chat head's status: the call timer's minutes, or 「입력 중」 while her reply is on its way or typing in.
  const callMinutes = Math.floor(sessionStudySeconds(shown, ending?.at ?? now) / 60)
  const replyOnItsWay = (sending || speaking) && !ending
  // The empty chat: nothing said and nothing on its way, once the first read is done (or failed: the status says so).
  const chatEmpty = messages.length === 0 && eventLines.length === 0 && !sending && !chat.room.failed && !(chat.room.loading.latest && !chat.room.loaded)
  const canSwitchMode = !finishing
  // 고급 is not to be had with the balance there is: the button is dimmed and says why (hover, focus, screen readers).
  const advancedLowAt = credits !== null && advancedShort(credits) ? credits : null
  const floatingErrors = [sync.error, devices.camera.error, pip.error].filter(Boolean)
  // Her reply came as text because the credits ran short for 메이트 음성: over the composer, or among the stage's
  // notices while the chat is closed (the voice is used most with the chat closed).
  // Or it was voiced but the voice never came (the server's speech failed): the same short note, its own words.
  // One at a time; each at most once a call.
  const voiceNoteShown = voiceNote === 'shown' ? 'fallback' : voiceMissingNote === 'shown' ? 'missing' : null
  const voiceFallbackNote = voiceNoteShown && (
    <p key={voiceNoteShown} className="voice-fallback-note" role="status" onAnimationEnd={(event) => {
      if (event.target !== event.currentTarget) return
      if (voiceNoteShown === 'fallback') setVoiceNote('done')
      else setVoiceMissingNote('done')
    }}>
      <Icon name="volumeOff" size={14} />
      <span>{voiceNoteShown === 'fallback' ? CREDIT_NOTICE_COPY.voiceFallback : CREDIT_NOTICE_COPY.voiceMissing}</span>
    </p>
  )
  const leaveQuote = selectLeaveQuote(backend.mateDetails[mate.id], mate)
  const cameraBusy = devices.camera.status === 'requesting'
  const backgroundMenu = cameraBackgroundMenu({ value: settings.cameraBackground, selfView: settings.selfView })
  // Grouped (GlassDock `group`): 대화 (누르고 말하기 · 채팅 · 메이트 음성) | 기기 (카메라 · 내 화면) | 화면 (PIP · 전체화면 · 설정) | 끊기.
  // The dock's 누르고 말하기 stays next to the composer's: with the chat closed it is the only one on screen.
  const dockItems: GlassDockItem[] = [
    {
      group: '대화',
      key: 'microphone',
      label: pushToTalk.supported ? (pushToTalk.snapshot.status === 'listening' ? '듣는 중' : '누르고 말하기') : PUSH_TO_TALK_TEXT.unsupported,
      tooltip: pushToTalk.supported ? (pushToTalk.snapshot.status === 'listening' ? '듣는 중 · 떼면 보내요' : '누르고 말하기 · 스페이스') : PUSH_TO_TALK_TEXT.unsupported,
      icon: pushToTalk.supported ? 'microphone' : 'microphoneOff',
      disabled: !pushToTalk.supported || finishing,
      listening: pushToTalk.snapshot.status === 'listening',
      onAction: () => {},
      onPressStart: () => pushToTalk.press('dock', window),
      onPressEnd: () => pushToTalk.release('dock'),
    },
    {
      group: '대화',
      key: 'chat',
      label: chatOpen ? '채팅 닫기' : '채팅 열기',
      tooltip: chatOpen ? '채팅 닫기' : '채팅 열기',
      icon: 'chat',
      pressed: chatOpen,
      expanded: chatOpen,
      shortcut: 'C',
      controls: 'connection-chat',
      onAction: () => setChatOpen(value => !value),
    },
    {
      // 「메이트 음성」 (T-2, the same value as the settings switch): her voice on replies, 20 credits a reply.
      group: '대화',
      key: 'voice',
      label: voiceOn ? '메이트 음성 끄기' : '메이트 음성 켜기',
      // Short of credits: the button stays pressable (the press says why in a notice) and its tooltip names what is needed.
      tooltip: voiceUnavailable ? VOICE_UNAVAILABLE : voiceOn ? `메이트 음성 끄기 · 답장마다 ${CREDIT_PRICING.voice} 크레딧` : credits !== null && voiceShort(credits) ? CREDIT_GATE_COPY.voiceTooltip(credits) : '메이트 음성 켜기',
      unavailable: !voiceOn && voiceShort(credits),
      icon: voiceOn ? 'volume' : 'volumeOff',
      pressed: voiceOn,
      disabled: voiceUnavailable || finishing,
      onAction: toggleVoice,
    },
    {
      group: '기기',
      key: 'camera',
      label: cameraBusy ? '카메라 연결 중' : camera ? '카메라 끄기' : '카메라 켜기',
      tooltip: cameraBusy ? '연결 중' : camera ? '카메라 끄기' : '카메라 켜기',
      icon: camera ? 'video' : 'videoOff',
      pressed: !!camera,
      device: true,
      disabled: cameraBusy,
      busy: cameraBusy,
      onAction: toggleCamera,
    },
    // 「내 화면」 next to the camera (folds into 「…」 first when the dock narrows; the camera, the microphone and 끊기 never
    // do): 「보이는 모습」 (내 모습 · 아바타) and the background. Always usable: with the camera off the background is the
    // backdrop behind my avatar. On while anything but 「없음」 · 「내 모습」 is chosen (camera-background-menu.ts).
    {
      group: '기기',
      key: 'background',
      label: '내 화면',
      tooltip: CAMERA_BACKGROUND_TOOLTIP,
      icon: 'image',
      active: backgroundMenu.active,
      expanded: backgroundOpen,
      hasPopup: 'dialog',
      secondary: true,
      popoverLabel: CAMERA_BACKGROUND_TOOLTIP,
      popover: <CameraBackgroundMenu value={settings.cameraBackground} selfView={settings.selfView} cameraOn={Boolean(camera)} onChange={updateSettings} />,
      onDismiss: closeBackground,
      onAction: () => setBackgroundOpen((open) => !open),
    },
    {
      // Picture-in-picture artwork (a small window over a large one), not 「minimize」, which reads as 「exit full screen」.
      // While the window is open the button brings it forward (DocumentPip.open focuses it).
      group: '화면',
      key: 'pip',
      // Without Document PiP (Safari, Firefox) it stays in place, dimmed, and says where 미니 모드 works (no error).
      ...(videoPip.available ? {
        // Safari: 미니 모드(보기 전용) (open: the button closes it; the window's own ⤶ also comes back here).
        label: videoPipOpen ? VIDEO_PIP_TEXT.close : VIDEO_PIP_TEXT.open,
        tooltip: `${VIDEO_PIP_TEXT.label} · ${VIDEO_PIP_TEXT.hint}`,
        icon: 'pip' as const,
        pressed: videoPipOpen,
        disabled: videoPip.status === 'opening',
        busy: videoPip.status === 'opening',
        secondary: true,
        // Inside the click: the PiP request must not wait for anything (user activation).
        onAction: () => { if (videoPipOpen) videoPip.close(); else videoPip.open() },
      } : {
        label: pip.status === 'open' ? '미니 모드 창으로 가기' : '미니 모드로 띄우기',
        tooltip: !pip.supported ? PIP_UNSUPPORTED : '미니 모드',
        icon: 'pip' as const,
        pressed: pip.status === 'open',
        disabled: pip.status === 'opening',
        unavailable: !pip.supported,
        busy: pip.status === 'opening',
        secondary: true,
        onAction: () => {
          if (!pip.supported) { setPipNote(true); return }
          void pip.open(PIP_WINDOW_SIZE[settings.pipSize])
        },
      }),
    },
    {
      group: '화면',
      key: 'fullscreen',
      label: isFullscreen ? '전체화면 종료' : '전체화면 전환',
      tooltip: isFullscreen ? '전체화면 종료' : '전체화면',
      icon: isFullscreen ? 'shrink' : 'expand',
      pressed: isFullscreen,
      secondary: true,
      onAction: toggleFullscreen,
    },
    {
      group: '화면',
      key: 'settings',
      label: '설정',
      tooltip: '설정',
      icon: 'sliders',
      hasPopup: 'dialog',
      secondary: true,
      onAction: () => setSettingsOpen(true),
    },
    {
      group: '끊기',
      key: 'leave',
      label: '연결 끊기',
      tooltip: '연결 끊기',
      icon: 'phoneOff',
      tone: 'danger',
      disabled: finishing,
      busy: finishing,
      onAction: () => setLeaveOpen(true),
    },
  ]

  return (
    <main
      ref={pageRef}
      id="main-content"
      tabIndex={-1}
      className="connection-page focus:outline-none"
      style={mateColorStyle(mate.id, mate.name) as CSSProperties}
      data-hangup={ending ? '' : undefined}
    >
      <ConnectionNotice />
      {/* The call "screen": the hang-up switches it off like a TV, so the titlebar and stage collapse as one. */}
      <div className="connection-screen" inert={Boolean(ending)}>
      <header className="desktop-window-titlebar mate-window-titlebar-static connection-titlebar" inert={narrating}>
        {/* Left: the CAPSULE logo | the mate. The logo is where one goes "home": leaving ends the call, so it asks first
            with the same 「연결 끊기」 popup as the dock's button. */}
        <div className="connection-titlebar-left">
          <button
            type="button"
            className="connection-titlebar-brand connection-titlebar-brand--action"
            aria-label="연결 끊기"
            aria-haspopup="dialog"
            disabled={finishing}
            onClick={() => setLeaveOpen(true)}
          >
            <Brand />
          </button>
          <span className="connection-titlebar-divider" aria-hidden="true" />
          {/* Her name, a short relation line and the world the call is in (when it is known: call-world.ts). */}
          <CallMateTitle name={mate.name} tag={mate.callTag} world={headerWorld} dotTitle="연결 중" />
        </div>

        {/* The middle of the bar (2026-12-01): 대화 모드 │ 말 걸기 — the two choices she is talked to by, together (they
            were split between the bar's right end and the stage's top left). */}
        <div ref={titlebarCenterRef} className="connection-titlebar-center">
          <div className="connection-mode-segment" role="group" aria-label="대화 모드">
            <button
              type="button"
              className="connection-mode-option"
              data-active={!isAdvanced || undefined}
              aria-pressed={!isAdvanced}
              disabled={!canSwitchMode}
              onClick={() => chooseMode('basic')}
              // The mode itself is free; her voice (the dock's button) is counted apart, so say so while it is on.
              title={voiceOn ? `기본 모드는 크레딧 없이 대화해요. 메이트 음성은 답장마다 ${CREDIT_PRICING.voice} 크레딧이 따로 들어요` : '기본 모드 · 크레딧 없음'}
            >
              <span>기본<span className="connection-mode-detail connection-mode-detail--free"> · 크레딧 없음</span></span>
            </button>
            {/* Short of credits: the button stays pressable (the press says why in a notice), dimmed, and what is needed shows
                as a tooltip on hover and on keyboard focus (like the dock's) — also its description for screen readers. */}
            <span className="connection-mode-item">
              <button
                type="button"
                className="connection-mode-option"
                data-active={isAdvanced || undefined}
                aria-pressed={isAdvanced}
                disabled={!canSwitchMode}
                onClick={() => chooseMode('advanced')}
                title={advancedLowAt !== null ? undefined : `고급 모드 · 1턴에 ${CREDIT_PRICING.advanced} 크레딧`}
                aria-describedby={advancedLowAt !== null ? advancedHintId : undefined}
                aria-disabled={advancedLowAt !== null && !isAdvanced || undefined}
                data-unavailable={advancedLowAt !== null && !isAdvanced || undefined}
              >
                <span>고급<span className="connection-mode-detail"> · 1턴 {CREDIT_PRICING.advanced}</span></span>
              </button>
              {advancedLowAt !== null && <span id={advancedHintId} role="tooltip" className="connection-mode-tooltip">{CREDIT_GATE_COPY.advancedTooltip(advancedLowAt)}</span>}
            </span>
          </div>
          <span className="connection-titlebar-divider" aria-hidden="true" />
          {/* 「말 걸기 빈도」 (= settings T-1, kept in sync): short labels; what each means in its tooltip and, for a
              moment after choosing, below. Only the choice is violet. */}
          <div className="connection-talk" role="radiogroup" aria-label="말 걸기 빈도">
            {/* What the three words choose: how often she speaks first (the group's name says it to screen readers). */}
            <span className="connection-talk-label" aria-hidden="true"><Icon name="chat" size={13} /><span className="connection-talk-label-text">말 걸기</span></span>
            {TALK_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={settings.talk === option.value}
                tabIndex={settings.talk === option.value ? 0 : -1}
                title={option.description}
                className="connection-talk-option"
                onClick={(event) => chooseTalk(option.value, event.currentTarget)}
                onKeyDown={(event) => {
                  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
                  if (!step) return
                  event.preventDefault()
                  const index = TALK_OPTIONS.findIndex((item) => item.value === settings.talk)
                  const next = TALK_OPTIONS[(index + step + TALK_OPTIONS.length) % TALK_OPTIONS.length]!
                  const group = event.currentTarget.parentElement
                  chooseTalk(next.value, group?.querySelectorAll<HTMLElement>('.connection-talk-option')[TALK_OPTIONS.indexOf(next)] ?? null)
                  requestAnimationFrame(() => group?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus())
                }}
              >
                {option.label}
              </button>
            ))}
          </div>
          {talkNote && <p ref={talkNoteRef} className="connection-talk-note" role="status">{talkNote.text}</p>}
        </div>

        {/* The right end, all open (no 「⋯」, user decision 2026-11-27): ? | 남은 크레딧 | 연결 시간. 친밀도 moved to the
            stage's card and 대화 모드 to the middle (2026-12-01). Narrowing, in this order: the world chip (≤ 1100px), the
            captions 「남은」 · 「크레딧 없음」 (≤ 1100px), 말 걸기's label, then the rest of the long words (≤ 760px); full words
            stay sr-only and in title. */}
        <div className="connection-titlebar-right">
          <DevicePrivacyInfo label="연결 화면 안내" className="connection-titlebar-help">
            <ConnectionHelpNote />
          </DevicePrivacyInfo>
          {/* 「남은 크레딧」: the whole balance that can be spent now (server `todayRemaining`; use-credit-display.ts). */}
          {credits !== null && (
            <span className="connection-titlebar-chip connection-credit-chip" title={`남은 크레딧 · ${credits.toLocaleString('ko-KR')}`}>
              <Icon name="coin" size={14} className="credit-coin" />
              <span className="connection-chip-caption connection-chip-long">남은</span>
              <span className="connection-chip-value">{credits.toLocaleString('ko-KR')}</span>
              <span className="sr-only">크레딧</span>
            </span>
          )}
          {/* The call time at the right end (hang-up, PIP and full screen live in the dock). */}
          <time className="connection-timer" aria-label="연결 시간">
            <AnimatedClock value={clock(sessionStudySeconds(shown, ending?.at ?? now))} />
          </time>
        </div>
      </header>

      <div className="connection-content" data-chat={chatOpen || undefined} inert={narrating}>
        <div ref={stageWrapRef} className="connection-stage-wrap">
          <div ref={stageRef} className="connection-stage" data-layout="mate" onClick={onStageClick} onPointerMove={onStagePointerMove} onPointerLeave={(event) => event.currentTarget.removeAttribute('data-over-mate')}>
            {/* The stage's top-left column: the 친밀도 card (where 「말 걸기」 used to be: the stage and its gauge, moving with
                the call) and, under it, the keyboard's way to tap the mate (shows on focus only, never over the card). */}
            <div className="connection-stage-corner">
              {showAffinity && affinityView && (
                <CallAffinityCard
                  view={affinityView}
                  stageName={affinityStage.stageName}
                  nextStageName={affinityStage.nextStageName}
                  leveled={stageLeveled}
                />
              )}
              <button type="button" className="connection-mate-pet" onClick={tapMate}>{mate.name} 쓰다듬기</button>
            </div>
            <section
              className="connection-mate"
              aria-label={mate.name}
              data-speaking={mouthTalking || undefined}
              style={{ background: CALL_STAGE_GRADIENT }}
            >
              {/* 미니 모드(보기 전용)'s video while inline: in the page (Safari plays and presents only such), behind the room. */}
              {videoPip.available && <div ref={videoPipHost} className="video-pip-host" aria-hidden="true" />}
              {callBackground && (
                <img
                  key={callBackground}
                  src={callBackground}
                  alt=""
                  aria-hidden="true"
                  className="connection-mate-bg-img"
                  draggable={false}
                  data-scene={scene?.background ? 'server' : undefined}
                  onError={() => backgroundFailed(callBackground)}
                />
              )}
              <div className="connection-mate-figure">
                {backend.live2dStage ? (
                  <>
                    {/* The model is in the 미니 모드 window: this still wears its outfit and stands where it stood. */}
                    {pip.window && <img key={stillBounce} data-bounce={stillBounce > 0 || undefined} src={callStill} width={800} height={600} alt="" className="connection-mate-fallback-img" />}
                    <Live2DFigure stage={backend.live2dStage} />
                  </>
                ) : (
                  <img key={stillBounce} data-bounce={stillBounce > 0 || undefined} src={callStill} width={800} height={600} alt="" className="connection-mate-fallback-img" />
                )}
              </div>
            </section>

            <section
              ref={selfTileRef}
              className="connection-self desktop-window"
              aria-label="내 화면"
              aria-roledescription="옮길 수 있는 창"
              data-movable=""
              aria-describedby={selfTileHintId}
              {...selfTileDrag.tile}
            >
              <span id={selfTileHintId} className="sr-only">끌어서 옮길 수 있어요. 키보드로는 방향키로 옮기고, Shift와 함께 누르면 더 크게 움직여요. Home 키를 누르면 기본 위치로 돌아와요. 아래쪽 모서리를 끌거나 더하기·빼기 키를 누르면 크기를 바꾸고, 0 키를 누르면 기본 크기로 돌아와요.</span>
              <div className="connection-self-titlebar">
                <span className="connection-self-title">나</span>
                <span
                  className="connection-self-camera-state"
                  data-camera-on={Boolean(camera) || undefined}
                  data-avatar={selfAvatarShown || undefined}
                  aria-hidden="true"
                >
                  <span className="connection-self-camera-dot" />
                  <Icon name={camera ? 'video' : 'videoOff'} size={12} />
                  {/* Camera on, shown as the avatar (「보이는 모습」 아바타): a small avatar mark. */}
                  {selfAvatarShown && <span className="connection-self-camera-avatar"><Icon name="user" size={12} /></span>}
                </span>
              </div>
              <div className="connection-self-body">
                {/* Camera on: me (+ background), or with 「아바타」 my Live2D avatar idling. Camera off: my
                    avatar idling over 「내 배경」; the still while it loads, fails, or with reduced motion / a low-end
                    device (self-tile.ts). */}
                <SelfTileBody
                  camera={camera}
                  selfView={settings.selfView}
                  cameraBackground={settings.cameraBackground}
                  onBackgroundFallback={selfViewFallback}
                  avatar={backend.visuals?.avatar}
                  recording={pushToTalk.snapshot.status === 'listening'}
                  background={callBackground}
                  still={
                    <div className="connection-avatar">
                      {state.profile.profileImage ? (
                        <AvatarImage src={state.profile.profileImage} alt="내 아바타" placeholder={<AvatarIllustration settings={state.profile.avatar} />} />
                      ) : (
                        <Icon name="user" size={32} />
                      )}
                    </div>
                  }
                />
              </div>
              {/* The corner handles (bottom left / right): drag to resize with the proportions kept, double click for the
                  default size. Pointer only; the keyboard's way is + / − / 0 on the tile (see the hint above). */}
              <span className="connection-self-resize" data-edge="left" aria-hidden="true" title="끌어서 크기 조절 · 두 번 누르면 기본 크기" {...selfTileDrag.resizeHandle('left')} />
              <span className="connection-self-resize" data-edge="right" aria-hidden="true" title="끌어서 크기 조절 · 두 번 누르면 기본 크기" {...selfTileDrag.resizeHandle('right')} />
            </section>
            {/* The tile's place after a key step (and why it did not move): read out politely. */}
            <span ref={selfTileLiveRef} className="sr-only" role="status" aria-live="polite" aria-atomic="true" />
            {/* The dialogue box (C1 「대사창」) over the dock, chat open or closed; 「누르고 말하기」's heard text,
                the sentence before it goes out and its notices stack over it. */}
            <CallDialogueBox
              name={mate.name}
              line={stageLine}
              waiting={sending && !ending}
              speaking={mouthTalking}
              linger={voicePlaying}
              announce={stageLineRead}
              onTypingChange={setLineTyping}
              onProgress={replyFaces.typed}
              onDone={setLineDone}
              above={(pushToTalk.snapshot.status !== 'idle' || pushToTalk.snapshot.notice || (pushToTalk.privacy && !pip.window)) && (
                <div className="connection-stt" data-status={pushToTalk.snapshot.status} role="status" aria-live="polite">
                  {/* The first-use notice shows where the user is talking: here, or in the PIP window while it is open. */}
                  {pushToTalk.privacy && !pip.window && <SttPrivacy onShown={pushToTalk.privacyShown} />}
                  {pushToTalk.snapshot.status !== 'idle' && (
                    <p className="connection-stt-text">
                      <span className="connection-stt-label">{PUSH_TO_TALK_STATUS_LABEL[pushToTalk.snapshot.status]}</span>
                      {pushToTalk.snapshot.text || (pushToTalk.snapshot.status === 'listening' ? '말해 보세요…' : '')}
                    </p>
                  )}
                  {pushToTalk.snapshot.status === 'unsent' && (
                    <p className="connection-stt-actions">
                      <button type="button" className="connection-stt-retry" onClick={pushToTalk.retry}>다시 보내기</button>
                      <button type="button" className="connection-stt-dismiss" onClick={pushToTalk.dismiss}>지우기</button>
                    </p>
                  )}
                  {pushToTalk.snapshot.notice && (
                    <p className="connection-stt-notice" data-tone={pushToTalk.snapshot.noticeTone}>{pushToTalk.snapshot.notice}</p>
                  )}
                </div>
              )}
            />
          </div>

          {(creditNotice.notice || floatingErrors.length > 0 || (showAffinity && sync.stageUp) || voice.status === 'blocked' || (voiceIntro && voiceOn) || (voiceOn && voiceUnavailable) || (voiceNoteShown && !chatOpen) || (dailyCapped && !chatOpen) || pipNote || selfViewNote || videoPipOpen || videoPip.error) && (
            <div className="connection-floating-notices" aria-live="polite">
              {!chatOpen && voiceFallbackNote}
              {/* Short of credits: refused or switched off (credit-gate.ts), said for ~3 s; `key` says it again each time. */}
              {creditNotice.notice && (
                <div key={creditNotice.notice.key} className="connection-notice-card connection-credit-notice" role="status">
                  <Icon name="coin" size={16} className="credit-coin" />
                  {creditNotice.notice.text}
                </div>
              )}
              {/* 메이트 음성 is on but this browser could not prepare the audio: no voice is asked for (or paid). */}
              {voiceOn && voiceUnavailable && (
                <div className="connection-notice-card connection-voice-unavailable" role="status">
                  <Icon name="volumeOff" size={16} />
                  {VOICE_UNAVAILABLE}
                </div>
              )}
              {selfViewNote && (
                <div className="connection-notice-card connection-self-view-fallback" role="status">
                  <Icon name="image" size={16} />
                  {CAMERA_BACKGROUND_FALLBACK_NOTICE}
                </div>
              )}
              {pipNote && (
                <div className="connection-notice-card connection-pip-unsupported" role="status">
                  <Icon name="pip" size={16} />
                  {PIP_UNSUPPORTED}
                </div>
              )}
              {/* 미니 모드(보기 전용): what it can do, while it is open; or that it did not open. */}
              {videoPipOpen && (
                <div className="connection-notice-card connection-pip-unsupported">
                  <Icon name="pip" size={16} />
                  {VIDEO_PIP_TEXT.hint}
                </div>
              )}
              {videoPip.error && (
                <div className="connection-notice-card">
                  <FeedbackMessage tone="error">{videoPip.error}</FeedbackMessage>
                </div>
              )}
              {voiceIntro && voiceOn && (
                <div className="connection-notice-card connection-voice-intro" role="status">
                  <Icon name="volume" size={16} />
                  메이트 목소리로 답해요 · 답장마다 {CREDIT_PRICING.voice} 크레딧
                </div>
              )}
              {/* The browser held her voice until a click or key press (autoplay rule); any press allows it, this too. */}
              {voice.status === 'blocked' && (
                <button type="button" className="connection-notice-card connection-voice-unlock" onClick={voice.player.unlock}>
                  <Icon name="volume" size={16} />
                  소리 켜기
                </button>
              )}
              {/* With the chat open, the log's stage-up line says it (the card would repeat it next to the panel). */}
              {showAffinity && <StageUpNotice stageUp={sync.stageUp} inLog={chatOpen} />}
              {dailyCapped && !chatOpen && (
                <div className="connection-notice-card">
                  <FeedbackMessage tone="warning">{DAILY_LIMIT_COPY.title}. {DAILY_LIMIT_COPY.body}</FeedbackMessage>
                </div>
              )}
              {floatingErrors.map((message, index) => (
                <div key={`${index}:${message}`} className="connection-notice-card">
                  <FeedbackMessage tone="error">{message}</FeedbackMessage>
                </div>
              ))}
            </div>
          )}

          <GlassDock
            className="connection-controls"
            ariaLabel="연결 컨트롤"
            containerRef={stageWrapRef}
            items={dockItems}
            moreLabel="추가 도구"
            moreMenuLabel="추가 연결 도구"
          />
        </div>

        {chatOpen && (
          <aside id="connection-chat" className="connection-chat desktop-window" aria-labelledby="connection-chat-title">
            {/* P1 「픽셀 대화 기록」 (2026-11-28): the dithered roof and capsule, her mini profile (face, the call's green dot,
                「통화 중 · 함께 N분」 from the call timer, 「입력 중」 while her reply is on its way) and a still close X. */}
            <header className="connection-chat-head">
              <PixelRoofStrip />
              <span className="connection-chat-avatar" aria-hidden="true">
                {mateFace ? <img src={mateFace} width={36} height={36} alt="" draggable={false} /> : <Icon name="user" size={18} />}
                <span className="connection-chat-status-dot" />
              </span>
              <div className="connection-chat-who">
                <h2 id="connection-chat-title">{mate.name}<span className="sr-only">{withParticle(mate.name, '과', '와').slice(mate.name.length)} 대화</span></h2>
                <p className="connection-chat-status">
                  {replyOnItsWay
                    ? <><span className="connection-chat-typing" aria-hidden="true"><span /><span /><span /></span>입력 중</>
                    : `통화 중 · ${callMinutes < 1 ? '방금 시작' : `함께 ${callMinutes}분`}`}
                </p>
              </div>
              <CallChatMenu
                mateId={mate.id}
                mateName={mate.name}
                blockedReason={callResetBlockedReason({ sending, talkStatus: pushToTalk.snapshot.status, finishing, ending: Boolean(ending) })}
                onBusyChange={setChatResetting}
                onReset={afterChatReset}
              />
              <CloseButton onClick={() => setChatOpen(false)} label="채팅 닫기" className="connection-chat-close" />
            </header>
            <div className="connection-log-wrap">
            <div
              ref={messageList}
              className="connection-messages"
              data-empty={chatEmpty || undefined}
              role="log"
              aria-label={`${withParticle(mate.name, '과', '와')} 대화`}
              aria-live="polite"
              aria-relevant="additions"
              onScroll={() => {
                const node = messageList.current
                if (node) followMessages.current = node.scrollHeight - node.scrollTop - node.clientHeight < 64
                if (followMessages.current) setUnread(0)
                if (node && node.scrollTop < 48 && chat.room.nextCursor && !chat.room.failed) void loadOlderMessages()
              }}
            >
              <ChatHistoryStatus room={chat.room} onRetry={chat.retry} />
              {/* Nothing said yet: one short line and the first words (the quick replies, moved up from the composer). */}
              {chatEmpty && (
                <div className="connection-chat-empty">
                  <span className="connection-chat-empty-art" aria-hidden="true">
                    <PixelImage name="capsule" scale={3} />
                    <PixelImage name="spark" className="connection-chat-empty-star" />
                    <PixelImage name="snowDotLilac" className="connection-chat-empty-star" />
                    <PixelImage name="spark" scale={1} className="connection-chat-empty-star" />
                  </span>
                  <p className="connection-chat-empty-text">{mate.name}에게 먼저 말 걸어 볼까요?</p>
                  <div className="connection-chat-starters" role="group" aria-label="첫마디">
                    {QUICK_REPLIES.map(text => (
                      <button key={text} type="button" disabled={sending || speaking || finishing} onClick={() => { void send(text, 'QUICK') }}>{text}</button>
                    ))}
                  </div>
                </div>
              )}
              <ChatLogGroups
                lines={messages}
                mateName={mate.name}
                mateFace={mateFace}
                userName={state.profile.name}
                now={now}
                notes={showAffinity ? [...callNotes, ...eventLines] : eventLines}
                renderNote={note => 'kind' in note
                  ? <EventLineNote note={note} mateName={mate.name} onDelete={note.messageId && state.profile.userId !== undefined ? () => askDelete({ id: note.id, messageId: note.messageId }, note) : undefined} />
                  : <StageUpLine stage={note.stage} stageName={note.stageName} />}
                typing={sending && messages.at(-1)?.sender !== 'character'}
                renderText={message => (
                  message.sender === 'character' && message.requestId && chat.room.reported.has(message.requestId) ? (
                    <ReportedReply text={message.text} />
                  ) : message.sender === 'character' && chat.localIds.has(message.id) ? (
                    <TypingMessage
                      id={message.id}
                      text={message.text}
                      seen={seenMessages}
                      onProgress={scrollLatest}
                      onTypingChange={reportTyping}
                    />
                  ) : (
                    message.text
                  )
                )}
                // The user's lines and her replies: 「지우기」 (55) on a line the server has an id for; her replies also 40 · 41.
                renderActions={message => {
                  if (message.delivery === 'pending' || state.profile.userId === undefined) return null
                  const onDelete = message.messageId ? () => askDelete(message) : undefined
                  if (message.sender === 'character' && message.requestId && !chat.room.reported.has(message.requestId)) {
                    return <ReplyActions userId={state.profile.userId} characterId={mate.characterId} requestId={message.requestId} rating={chat.room.ratings[message.requestId] ?? null} onDelete={onDelete} />
                  }
                  return onDelete && !(message.sender === 'character' && message.requestId) ? <LineActions onDelete={onDelete} /> : null
                }}
              />
            </div>
            <p className="sr-only" role="status">{deleteStatus || resetStatus}</p>
            {pendingDelete && createPortal(
              <MessageDeleteDialog onConfirm={confirmDelete} onClose={() => setPendingDelete(null)} />,
              document.body,
            )}
            {unread > 0 && (
              <button type="button" className="connection-new-pill" onClick={jumpToLatest}>
                새 메시지{unread > 1 ? ` ${unread}개` : ''}<span aria-hidden="true"> ↓</span>
              </button>
            )}
            </div>
            {dailyCapped && dailyLimit && (
              <DailyLimitNotice
                busy={sending}
                onAdvanced={() => {
                  const retry = dailyLimit
                  // Short of credits 고급 is refused (the notice says so) and the line waits in the box.
                  if (chooseMode('advanced')) void send(retry.text, retry.inputType)
                }}
              />
            )}
            {voiceFallbackNote}
            {error && (
              <div className="connection-chat-error">
                <FeedbackMessage tone="error">{error}</FeedbackMessage>
              </div>
            )}
            <ChatComposer
              name={mate.name}
              text={draft}
              onChange={setDraft}
              onSend={sendTyped}
              sendDisabled={chatClosed}
              placeholder={dailyCapped ? DAILY_LIMIT_COPY.placeholder : undefined}
              waiting={sending}
              hint
              quickReplies={chatEmpty ? undefined : QUICK_REPLIES}
              onQuickReply={(text) => { void send(text, 'QUICK') }}
              // The same 누르고 말하기 as the dock's button (one press at a time, usePushToTalk).
              talk={{
                supported: pushToTalk.supported,
                listening: pushToTalk.snapshot.status === 'listening',
                disabled: finishing,
                label: !pushToTalk.supported ? PUSH_TO_TALK_TEXT.unsupported : pushToTalk.snapshot.status === 'listening' ? '듣는 중 · 떼면 보내요' : '누르고 말하기',
                onPressStart: () => pushToTalk.press('composer', window),
                onPressEnd: () => pushToTalk.release('composer'),
              }}
            />
          </aside>
        )}
      </div>
      {/* 세계관 도입 나레이션: in the screen, so the pickup's 「TV on」 opens on it; the call behind stays inert meanwhile. */}
      {narrating && active && startIntro && <WorldIntroNarration key={active.id} intro={startIntro} onDone={() => finishIntro(active.id)} />}
      </div>

      {/* Hang-up stage (always mounted so the motion can start on the click's frame). */}
      <div className="connection-hangup" data-waiting={endingWait || undefined} aria-hidden={!ending}>
        <div className="connection-hangup-dim" />
        <div className="connection-hangup-crt" />
        {/* The handset turns from the call's purple to the end-call red as it is hung up. */}
        <div className="connection-hangup-handset">
          <img src={hangupHandset} width={480} height={480} alt="" decoding="async" draggable={false} />
          <img className="connection-hangup-handset-red" src={hangupHandsetRed} width={480} height={480} alt="" decoding="async" draggable={false} />
        </div>
        {/* Like a phone's call-ended screen: the label and the final call time. */}
        <p className="connection-hangup-ended" aria-hidden="true">
          <span className="connection-hangup-ended-dot" />
          <strong>통화 종료</strong>
          <time>{ending ? clock(sessionStudySeconds(ending.session, ending.at)) : ''}</time>
        </p>
        {ending && <p className="sr-only" role="status">연결을 끊었어요. 연결 기록으로 이동해요.</p>}
        <p className="connection-hangup-wait">{endingWait ? '연결 기록을 정리하고 있어요' : ''}</p>
      </div>

      {pip.window && (
        <ConnectionPip
          target={pip.window}
          mate={mate}
          stage={backend.live2dStage}
          still={callStill}
          onTapMate={tapMate}
          talk={{
            supported: pushToTalk.supported,
            listening: pushToTalk.snapshot.status === 'listening',
            text: pushToTalk.snapshot.status === 'idle' ? '' : pushToTalk.snapshot.text,
            notice: pushToTalk.snapshot.notice,
            disabled: finishing,
            start: () => pushToTalk.press('pip', pip.window),
            end: () => pushToTalk.release('pip'),
            privacy: pushToTalk.privacy,
            onPrivacyShown: pushToTalk.privacyShown,
            unsent: pushToTalk.snapshot.status === 'unsent',
            retry: pushToTalk.retry,
            status: pushToTalk.snapshot.status,
            noticeTone: pushToTalk.snapshot.noticeTone,
            dismiss: pushToTalk.dismiss,
          }}
          // The call's own chat box: the same text, send and closed rule (what goes is in the chat log as any line).
          chat={{
            text: draft,
            onChange: setDraft,
            onSend: sendTyped,
            sendDisabled: chatClosed,
            waiting: sending,
            placeholder: dailyCapped ? DAILY_LIMIT_COPY.placeholder : undefined,
            notice: callChatNotice({ credit: creditNotice.notice, error, dailyCapped }),
          }}
          speech={showPipSpeech ? (latestReply && (latestReply.createdAt ?? 0) >= speech.at ? latestReply.text : speech.text) : undefined}
          // The call stage's own parts, small: the same background and 친밀도, the call time, 말하는 중 / her reply on its way.
          speaking={mouthTalking}
          waiting={showPipSpeech && sending && !ending}
          background={callBackground}
          world={headerWorld}
          affinity={showAffinity && affinityView ? { view: affinityView, stageName: affinityStage.stageName, nextStageName: affinityStage.nextStageName, leveled: stageLeveled } : null}
          time={clock(sessionStudySeconds(shown, ending?.at ?? now))}
          onReturn={() => { window.focus(); pip.close() }}
        />
      )}
      {videoPip.available && <p className="sr-only" role="status" aria-live="polite">{videoPip.announcement}</p>}
      {videoPip.debug && videoPip.available && <VideoPipDiagnostics stats={videoPip.stats} stream={videoPip.stream} />}
      {settingsOpen && (
        <Suspense fallback={null}>
          <AccountSettingsDialog initialView="settings" onClose={() => setSettingsOpen(false)} />
        </Suspense>
      )}

      {/* 「카메라 없이 하기」 is the way back (Esc and the backdrop do the same), so no X in the header (2026-11-26). */}
      <Dialog open={privacyOpen} onClose={() => setPrivacyOpen(false)} title="카메라 사용 안내" tone="info" showCloseButton={false}>
        <p className="text-muted">카메라를 켜면 자리 비움·고개 돌림·졸음·핸드폰 같은 딴짓에 메이트가 반응해요. 영상은 이 기기 안에서만 확인하고 저장하거나 보내지 않아요.</p>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <Button variant="secondary" onClick={() => setPrivacyOpen(false)} data-dialog-initial-focus>카메라 없이 하기</Button>
          <Button onClick={() => { setPrivacySeen(true); setPrivacyOpen(false); void controller.request('camera') }}>카메라 켜기</Button>
        </div>
      </Dialog>

      <Dialog
        open={leaveOpen}
        onClose={() => { if (!finishing) setLeaveOpen(false) }}
        dismissible={!finishing}
        // 「계속하기」 is the way back (Esc and the backdrop do the same), so no X in the header (2026-11-26).
        showCloseButton={false}
        title={`${withParticle(mate.name, '과', '와')}의 연결을 끊을까요?`}
        className="connection-leave-dialog"
      >
        {leaveQuote && (
          <div className="connection-leave-quote">
            <span className="connection-leave-quote-name">{mate.name}</span>
            <p>{leaveQuote}</p>
          </div>
        )}
        {finishError && <FeedbackMessage tone="error" className="mt-4">{finishError}</FeedbackMessage>}
        {shown.presenceKnown === false && (
          <p className="mt-3 text-muted">
            이전 자리 지킴 시간을 불러오지 못했어요. 지금 끝내면 이어서 연결한 동안의 자리 지킴만 기록돼요.
          </p>
        )}
        <div className="mt-6 flex justify-end gap-3">
          <Button
            variant="secondary"
            disabled={finishing}
            onClick={() => setLeaveOpen(false)}
            data-dialog-initial-focus
          >
            계속하기
          </Button>
          <Button
            variant="danger-solid"
            loading={finishing}
            onClick={() => { void finish(true) }}
          >
            연결 끊기
          </Button>
        </div>
      </Dialog>
    </main>
  )
}
