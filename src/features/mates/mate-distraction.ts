/**
 * Local distraction reactions on the connection screen (MediaPipe `BehaviorMonitor` → mate speaks to help the user
 * refocus). Runs entirely on-device with no backend event call (API 18 rejects HEAD_TURN/DROWSY/YAWN/PHONE with 400)
 * and no credit cost, mirroring `mate-tap.ts` in structure and persona tone.
 *
 * - Detects: `phone` (핸드폰), `drowsy` (졸음), `headTurn` (고개 돌림), `away` (자리 비움), `yawn` (하품).
 * - Respects 「말 걸기 빈도」 (`settings.talk`): `quiet` stays silent, `sometimes` and `often` tune global/per-kind cooldowns.
 * - Never interrupts an in-flight reply, voice playback, typing bubble, or push-to-talk; a skipped detection does not consume cooldown.
 */

import type { BehaviorKind } from '../media/behavior-rules.ts'
import type { V2ExpressionName } from '../mate-render/expression-map.ts'
import type { TalkFrequency } from './connection-preferences.ts'
import { isMateId, type MateId } from './mate-registry.ts'

export type DistractionKind = 'phone' | 'drowsy' | 'headTurn' | 'away' | 'yawn'

/** Highest priority first when multiple distractions start in the same observation tick. */
export const DISTRACTION_PRIORITY: readonly DistractionKind[] = ['phone', 'drowsy', 'headTurn', 'away', 'yawn']

/** Event code passed to `cue` (expression scheduler) and `logEventLine` (call-event-notes). */
export const DISTRACTION_EVENTS: Readonly<Record<DistractionKind, string>> = {
  phone: 'PHONE',
  drowsy: 'DROWSY',
  headTurn: 'HEAD_TURN',
  away: 'DISTRACTION_AWAY',
  yawn: 'YAWN',
}

export const DISTRACTION_COOLDOWN_BY_TALK: Readonly<Record<TalkFrequency, { globalMs: number; kindMs: number } | null>> = {
  quiet: null,
  sometimes: { globalMs: 20_000, kindMs: 45_000 },
  often: { globalMs: 12_000, kindMs: 25_000 },
}

type DistractionLine = readonly [face: V2ExpressionName, line: string]

const DISTRACTION_LINES: Readonly<Record<MateId, Readonly<Record<DistractionKind, readonly DistractionLine[]>>>> = {
  chaerin: {
    headTurn: [
      ['sulky', '야, 어디 봐? 딴 데 보지 말고 책이나 봐!'],
      ['contempt', '고개 돌리지 마. 딴짓하는 거 다 보이거든?'],
      ['focus', '어딜 그렇게 봐? 지금 집중할 시간이잖아.'],
    ],
    drowsy: [
      ['angry', '야! 눈 감고 있지 마! 일어나, 집중해!'],
      ['sulky', '너 지금 졸지? 딱 걸렸거든? 얼른 정신 차려!'],
      ['focus', '눈 떠, 눈! 조금만 더 힘내서 집중하자.'],
    ],
    phone: [
      ['angry', '야, 핸드폰 내려놔! 딴짓하지 말고 집중해!'],
      ['sulky', '폰 보는 거 다 보이거든? 잠깐만 내려놓고 하자.'],
      ['contempt', '핸드폰은 이따 쉬는 시간에 봐. 지금 집중해야지!'],
    ],
    yawn: [
      ['sulky', '하품 크게 하네… 졸려도 조금만 더 집중해 봐!'],
      ['focus', '물 한 모금 마시고 정신 차려. 나도 같이 하고 있잖아.'],
      ['laugh', '벌써 졸리면 어떡해. 기지개 한 번 펴고 다시 집중!'],
    ],
    away: [
      ['sulky', '어디 가? 딴짓하지 말고 빨리 돌아와서 집중해!'],
      ['contempt', '잠깐, 자리 비운 거야? 금방 돌아와, 알았지?'],
      ['focus', '야, 어디 갔어? 빨리 와서 하던 거 마저 하자!'],
    ],
  },
  dohyun: {
    headTurn: [
      ['focus', '야, 어디 보냐. 딴 데 보지 말고 다시 집중해.'],
      ['contempt', '고개 그만 돌리고 앞 봐. 금방 흐트러진다.'],
      ['sulky', '뭐가 그렇게 신경 쓰여. 일단 이거부터 끝내자.'],
    ],
    drowsy: [
      ['angry', '야, 졸지 마. 눈 뜨고 조금만 더 집중하자.'],
      ['focus', '졸린 거 다 티 나. 허리 펴고 정신 차려.'],
      ['sulky', '지금 자면 아깝잖아. 잠깐 물 마시고 다시 해.'],
    ],
    phone: [
      ['contempt', '폰 내려놔. 한 번 보기 시작하면 끝도 없잖아.'],
      ['focus', '핸드폰은 뒤집어 둬. 지금 집중할 때야.'],
      ['sulky', '야, 폰 만지는 거 다 보여. 이따가 보고 지금 하자.'],
    ],
    yawn: [
      ['focus', '하품 나오냐. 기지개 한 번 켜고 다시 집중해 봐.'],
      ['laugh', '졸리면 잠깐 숨 고르고 와. 대신 딴짓은 말고.'],
      ['focus', '피곤해도 조금만 더 버텨 보자. 나도 옆에 있잖아.'],
    ],
    away: [
      ['focus', '어디 가냐. 딴짓하지 말고 금방 돌아와서 집중해.'],
      ['sulky', '자리 비웠네… 빨리 와서 마저 하자.'],
      ['contempt', '어디 갔어. 흐름 끊기기 전에 얼른 돌아와.'],
    ],
  },
}

const FALLBACK_LINES: Readonly<Record<DistractionKind, DistractionLine>> = {
  headTurn: ['focus', '잠깐 딴 데 본 거 아니지? 다시 집중해 보자!'],
  drowsy: ['angry', '졸리지? 기지개 한 번 펴고 다시 집중하자!'],
  phone: ['sulky', '핸드폰은 잠깐 내려놓고 지금 일에 집중해 보자!'],
  yawn: ['focus', '하품 나오네! 물 한 모금 마시고 다시 집중하자.'],
  away: ['sulky', '잠깐 자리 비웠네! 빨리 돌아와서 마저 집중하자.'],
}

export type DistractionReaction = {
  kind: DistractionKind
  event: string
  face: V2ExpressionName
  line: string
}

function isDistractionKind(kind: BehaviorKind): kind is DistractionKind {
  return (DISTRACTION_PRIORITY as readonly string[]).includes(kind)
}

export class MateDistraction {
  private lastAt = -Infinity
  private readonly lastByKind = new Map<DistractionKind, number>()
  private readonly lastLineIndex = new Map<DistractionKind, number>()
  private readonly random: () => number

  constructor(random: () => number = Math.random) {
    this.random = random
  }

  reset() {
    this.lastAt = -Infinity
    this.lastByKind.clear()
    this.lastLineIndex.clear()
  }

  /**
   * Picks a focus reminder for newly started distractions, or `null` when muted, busy, or cooling down.
   * A skipped reaction never advances cooldowns.
   */
  react(input: {
    mateId: string
    started: readonly BehaviorKind[]
    talk: TalkFrequency
    busy: boolean
    now?: number
  }): DistractionReaction | null {
    const cooldown = DISTRACTION_COOLDOWN_BY_TALK[input.talk]
    if (!cooldown || input.busy || !input.started.length) return null
    const now = input.now ?? Date.now()
    if (now - this.lastAt < cooldown.globalMs) return null

    const candidates = input.started
      .filter(isDistractionKind)
      .sort((a, b) => DISTRACTION_PRIORITY.indexOf(a) - DISTRACTION_PRIORITY.indexOf(b))

    const picked = candidates.find(kind => {
      const prev = this.lastByKind.get(kind)
      return prev === undefined || now - prev >= cooldown.kindMs
    })
    if (!picked) return null

    this.lastAt = now
    this.lastByKind.set(picked, now)

    const lines = isMateId(input.mateId) ? DISTRACTION_LINES[input.mateId][picked] : undefined
    if (!lines?.length) {
      const [face, line] = FALLBACK_LINES[picked]
      return { kind: picked, event: DISTRACTION_EVENTS[picked], face, line }
    }
    const previousIndex = this.lastLineIndex.get(picked) ?? -1
    let index = Math.floor(this.random() * lines.length)
    if (index === previousIndex && lines.length > 1) index = (index + 1) % lines.length
    this.lastLineIndex.set(picked, index)
    const [face, line] = lines[index]!
    return { kind: picked, event: DISTRACTION_EVENTS[picked], face, line }
  }
}
