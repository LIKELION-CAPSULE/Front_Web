import { ApiError } from '../../shared/api/client.ts'
import { nextSeoulMidnight } from '../../shared/lib/format.ts'

/**
 * Credit shortages in a conversation (docs/API_FRONT_GAP_2026-11-25.md §5):
 * - 고급 모드 short of credits: 20 · 28 answer 409 `CREDIT_INSUFFICIENT` (`detail.credits`); nothing was sent, so the
 *   line can go again in 기본 모드 (no credits).
 * - a voice reply short of credits: no error, the reply comes as text (`done.voice` false); said once, briefly.
 */
export function creditShortage(reason: unknown): { credits: number | null } | null {
  if (!(reason instanceof ApiError) || reason.code !== 'CREDIT_INSUFFICIENT') return null
  const credits = reason.detail?.credits
  const remaining = typeof credits === 'number' && Number.isFinite(credits)
    ? credits
    : credits && typeof credits === 'object' && typeof (credits as { todayRemaining?: unknown }).todayRemaining === 'number'
      ? (credits as { todayRemaining: number }).todayRemaining
      : null
  return { credits: remaining }
}

/**
 * 기본 모드 replies are capped per user per day (20 · 28, #372): over it, 429 `DAILY_CHAT_LIMIT` with `detail.resetAt`
 * (ISO, the next 00:00 KST). Not counted: 고급 모드, and a resend with the same `requestId`. It comes before the stream
 * opens, as plain JSON. `resetAt`: when it opens again (the server's, else the next Seoul midnight).
 */
export function dailyChatLimit(reason: unknown, now = Date.now()): { resetAt: number } | null {
  if (!(reason instanceof ApiError) || reason.code !== 'DAILY_CHAT_LIMIT') return null
  const raw = reason.detail?.resetAt
  const parsed = typeof raw === 'string' ? Date.parse(raw) : Number.NaN
  return { resetAt: Number.isFinite(parsed) && parsed > now ? parsed : nextSeoulMidnight(now) }
}

/**
 * The voice-fallback note: only when a voice reply was asked for (`tts: true`, voice-reply.ts `voiceRequested`) and
 * came as text (`done.voice` false: credits short), and only the first time in a call.
 */
export function shouldNoteVoiceFallback(input: { requestedVoice: boolean; voice: boolean | undefined; noted: boolean }) {
  return input.requestedVoice && input.voice === false && !input.noted
}

/** The stage's warning by what ran short (credit-utils.ts `callCreditsShortage`); and the voice button's tooltip while it is short. */
export const CALL_SHORT_COPY = {
  voice: '크레딧이 부족해서 메이트 음성은 나오지 않아요. 글로는 계속 대화할 수 있어요.',
  advanced: '크레딧이 부족해요. 기본 대화로 계속할 수 있어요.',
  both: '크레딧이 부족해서 고급 대화와 메이트 음성은 쓸 수 없고, 기본 대화는 글로 계속할 수 있어요.',
  voiceTooltip: '크레딧 부족 · 음성 없이 글로 와요',
} as const

export const DAILY_LIMIT_COPY = {
  title: '오늘 기본 대화는 다 썼어요',
  body: '자정(00:00)에 다시 열려요. 고급 모드는 크레딧으로 계속할 수 있어요.',
  advanced: '고급 모드로 계속',
  /** The composer's placeholder while 기본 모드 is closed for the day. */
  placeholder: '오늘 기본 대화는 끝났어요',
} as const

export const CREDIT_NOTICE_COPY = {
  title: '크레딧이 부족해요',
  body: '기본 모드는 크레딧 없이 대화해요.',
  remaining: (credits: number) => `남은 크레딧 ${credits.toLocaleString('ko-KR')}`,
  basic: '기본 모드로 계속',
  invite: '친구 초대로 받기',
  voiceFallback: '크레딧이 모자라 이번 답장은 글로만 보여 드려요.',
  /** Voiced (and charged) by the server, but no voice came (its speech failed): facts only, no promise of a refund. */
  voiceMissing: '목소리를 불러오지 못해 이번 답장은 글로만 보여 드려요.',
} as const
