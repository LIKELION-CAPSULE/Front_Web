import { CREDIT_PRICING } from './credit-utils.ts'

/*
 * Short of credits (user decision 2026-12-02): nothing stays on with a standing warning. 메이트 음성 (20 a reply) and 고급
 * 모드 (30 a turn) are turned off — or refused when the user turns them on — and a short notice says so for a moment.
 * The balance is the server's (the header chip's `useCreditDisplay`), never `backend.wallet`. `null` = not known yet:
 * nothing is refused, switched off or warned about then.
 */

/** Whether a voice reply (20) can be paid for; an unknown balance counts as enough (nothing is decided without it). */
export const voiceShort = (balance: number | null): boolean => balance !== null && balance < CREDIT_PRICING.voice
/** Whether a 고급 모드 turn (30) can be paid for; the voice is judged apart (`voiceShort`). */
export const advancedShort = (balance: number | null): boolean => balance !== null && balance < CREDIT_PRICING.advanced

export const CREDIT_GATE_COPY = {
  /** Turning it on is refused. */
  voiceRefused: '크레딧이 부족해서 메이트 음성을 켤 수 없어요',
  advancedRefused: '크레딧이 부족해서 고급 모드를 쓸 수 없어요',
  /** It was on and the balance fell under what it needs. */
  voiceOff: '크레딧이 부족해서 메이트 음성을 껐어요',
  advancedOff: '크레딧이 부족해서 기본 모드로 바꿨어요',
  /** Both fell short at once (under 20 with 고급 on). */
  bothOff: '크레딧이 부족해서 기본 모드로 바꾸고 메이트 음성을 껐어요',
  /** What the buttons say (tooltip and description) while short. */
  voiceTooltip: (balance: number) => `메이트 음성은 답장마다 크레딧 ${CREDIT_PRICING.voice}이 필요해요 (지금 ${balance.toLocaleString('ko-KR')})`,
  advancedTooltip: (balance: number) => `고급 모드는 한 번에 크레딧 ${CREDIT_PRICING.advanced}이 필요해요 (지금 ${balance.toLocaleString('ko-KR')})`,
} as const

/** What was already switched off during the current drop (cleared once the balance is enough again, or the option is off). */
export type CreditAutoOffMemory = { voice: boolean; advanced: boolean }
export const NO_AUTO_OFF: CreditAutoOffMemory = { voice: false, advanced: false }

export type CreditAutoOff = { turnOffVoice: boolean; turnOffAdvanced: boolean; memory: CreditAutoOffMemory }

/**
 * What to switch off for the balance now: 메이트 음성 on under 20 → off; 고급 on under 30 → 기본. Once per drop:
 * `memory` remembers what was already switched off while the balance stayed short, so a switch that did not take
 * (or a setting read arriving late) is not answered again and again; the balance rising again (or the option being
 * off) clears it. No balance yet → no decision, `memory` as it was.
 */
export function creditAutoOff(input: { voiceOn: boolean; advanced: boolean; balance: number | null }, memory: CreditAutoOffMemory = NO_AUTO_OFF): CreditAutoOff {
  const { balance } = input
  if (balance === null) return { turnOffVoice: false, turnOffAdvanced: false, memory }
  const voice = input.voiceOn && voiceShort(balance)
  const advanced = input.advanced && advancedShort(balance)
  return {
    turnOffVoice: voice && !memory.voice,
    turnOffAdvanced: advanced && !memory.advanced,
    memory: { voice, advanced },
  }
}
