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

// Written from each mate's persona (backend `characters/<code>/profile.yml` bible): 채린 short blunt 반말 that hides the
// care (「~거든?」, 딸기우유), never opening on 「…」 (profile v24); 도현 plain and dry, teases (「또 그러네」), suggests
// rather than orders (he hates being made to do things). No study premise (채린 profile v15 · v25): the user may be
// working. A nudge, never a scolding: one short beat, no 「집중해!」 on every line.
const DISTRACTION_LINES: Readonly<Record<MateId, Readonly<Record<DistractionKind, readonly DistractionLine[]>>>> = {
  chaerin: {
    headTurn: [
      ['sulky', '어디 봐? …거기 뭐 있는데. 책이나 봐!'],
      ['contempt', '고개 돌린 거 다 보이거든? 딴짓 금지.'],
      ['shy', '야, 이쪽. …아니, 나 보라는 거 아니거든?'],
    ],
    drowsy: [
      ['angry', '야! 자지 마! …진짜 깨운다?'],
      ['sulky', '눈 감겼거든? 졸 거면 세수라도 하고 와.'],
      ['focus', '졸려? 조금만 버텨. 나도 안 자고 있잖아.'],
    ],
    phone: [
      ['angry', '폰 내려놔. 하던 거 아직 안 끝났거든?'],
      ['contempt', '뭘 그렇게 봐? …됐고, 폰 엎어 놔.'],
      ['shy', '폰은 쉬는 시간에 봐. …나랑 같이 보든가.'],
    ],
    yawn: [
      ['laugh', '하품 진짜 크게 하네. …다 봤거든?'],
      ['sulky', '졸리면 딸기우유라도 마셔. …사다 줄 생각은 없지만.'],
      ['focus', '기지개 한 번 펴. 그리고 하던 거 마저 해!'],
    ],
    away: [
      ['sulky', '어디 갔어? …빨리 와. 기다리는 거 아니거든?'],
      ['contempt', '말도 없이 자리 비웠네. 오면 딸기우유 쏘는 거다.'],
      ['focus', '야, 어디 갔냐고. 하던 거 마저 해야지.'],
    ],
  },
  dohyun: {
    headTurn: [
      ['focus', '어디 보냐. …뭐 있으면 말하고.'],
      ['laugh', '또 그러네. 고개 돌아가는 거 다 보여.'],
      ['sulky', '자꾸 딴 데 보네. 무슨 일 있냐?'],
    ],
    drowsy: [
      ['focus', '졸리면 10분만 엎드려 있어. 깨워 줄게.'],
      ['sulky', '눈 감긴다. 세수라도 한 번 하고 오든가.'],
      ['focus', '어제 늦게 잤냐. …조금만 더 버티자.'],
    ],
    phone: [
      ['contempt', '폰 보기 시작하면 끝도 없잖아. 잠깐 엎어 둬.'],
      ['laugh', '또 폰이냐. …급한 거 아니면 이따 봐.'],
      ['focus', '폰은 이거 끝내고 봐. 나도 안 볼게.'],
    ],
    yawn: [
      ['laugh', '하품 크게도 한다. 졸리냐?'],
      ['focus', '나 아아 한 잔 더 해야겠다. 너도 뭐 마시고 와.'],
      ['sulky', '피곤하지. …그래도 이거까진 하자. 나도 할게.'],
    ],
    away: [
      ['focus', '어디 갔냐. …금방 오겠지.'],
      ['sulky', '자리 비웠네. 네 자리는 맡아 둘게.'],
      ['contempt', '말도 없이 가냐. …빨리 와.'],
    ],
  },
}

const FALLBACK_LINES: Readonly<Record<DistractionKind, DistractionLine>> = {
  headTurn: ['focus', '잠깐 딴 데 봤지? 다시 해 보자.'],
  drowsy: ['sulky', '졸리지? 기지개 한 번 켜고 다시 하자.'],
  phone: ['sulky', '휴대폰은 잠깐 내려놓고, 하던 거 마저 하자.'],
  yawn: ['focus', '하품 나오네. 물 한 모금 마시고 다시 해 보자.'],
  away: ['sulky', '자리 비웠네? 오면 이어서 하자.'],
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
