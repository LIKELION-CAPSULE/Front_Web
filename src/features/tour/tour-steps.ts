/**
 * The service tour (홈 「사용법 보기」): the service's four pillars (PM 의견 + user decision 2026-12-01) — 메이트 선택 (홈 메이트
 * 카드) → 대화·반응 (연습 통화: the chat, 누르고 말하기, and a tap on the mate) → 미니 모드 (연습 통화의 독) → 친밀도·세계관
 * (내 메이트) → 마무리, 5 steps. The 캡슐 마스코트 (친구 초대 화면의 보라 후드) guides instead of 채린's cursor: each step
 * lights its marks together (the rest of the screen is blurred) and the mascot says a title and a line under it in a
 * large bubble beside it, in the polite form (the PM's wording). The last card says where the day's credits and the
 * settings are.
 *
 * Dependency-free so Node tests can check the script. The controller (ServiceTour.tsx) moves between steps and screens
 * only when the user presses 「다음」/「이전」; nothing on the real screen is pressed. The one thing the user may press is
 * the practice call's mate (a step's `tapMate`): her small reaction on the practice screen, nothing real.
 */

import { DAILY_ATTENDANCE_CREDIT } from '../attendance/attendance-config.ts'

export type TourScreen = 'home' | 'call' | 'my-mates' | 'outro'

export const SCREEN_LABELS: Readonly<Record<TourScreen, string>> = {
  home: '홈',
  call: '연습 통화',
  'my-mates': '내 메이트',
  outro: '마무리',
}

export type TourFeature = 'affinity'

/**
 * The mascot's pose for a step (tour-mascot.ts): `wink` (주먹) and `cheer` (만세) from the invite screen, and `pointing`,
 * `explaining`, `waving` (src/assets/tour-mascot/). A pose without its own art falls back to one of the first two.
 */
export type MascotPose = 'wink' | 'cheer' | 'pointing' | 'explaining' | 'waving'

/** One thing a step lights (all of a step's marks are lit together, as one area). */
export type TourMark = {
  /** CSS selectors tried in order; the first present element is the target. */
  targets: readonly string[]
  /** Hidden by a mate feature flag in production (mate-features.ts): the mark is left out when the flag is off. */
  feature?: TourFeature
  /** The opposite: lit only while the flag is off (what stands in for the hidden feature's mark). */
  unless?: TourFeature
}

/** A part of the screen the mascot and its bubble must not cover; `area` narrows it to a share of the element's box. */
export type TourAvoid = {
  selector: string
  area?: { left: number; top: number; right: number; bottom: number }
  /** Covering it costs this many times more than another kept-clear part (the mate's face, on a screen too small for all). */
  weight?: number
}

export type TourStep = {
  id: string
  screen: TourScreen
  /**
   * Lit together. The step waits for the first one (its anchor; missing in time, the step is skipped); the others are
   * lit when they are on screen. Empty: nothing lit (the outro, a card in the middle).
   */
  marks: readonly TourMark[]
  /** The bubble's first line, in bold: what the step is about (polite form). */
  title: string
  /** The line under it (the old one-line `say`): polite form, one or two short sentences. */
  say: string
  /** Small lines under it (the last card: the day's credits, where the settings are). */
  notes?: readonly string[]
  /** An invitation to do something on this screen, under the line (「메이트를 눌러 보세요」). */
  hint?: string
  /** The title and line when a mark of this step is left out by its feature flag (they must not name a hidden feature). */
  titleWithout?: string
  sayWithout?: string
  /** The line in a browser without 미니 모드 (older Firefox, phones), which must not offer it. */
  sayWithoutPip?: string
  /** The line in Safari, whose 미니 모드 is view-only (`pipViewOnly`). */
  sayViewOnlyPip?: string
  pose?: MascotPose
  /** Kept clear by the mascot and its bubble, besides the lit area. */
  avoid?: readonly TourAvoid[]
  /** A narrower bubble (the practice call: it fits beside the mate's face). */
  narrow?: boolean
  /** The practice call's mate answers a press on her face (the one thing the tour lets the user press). */
  tapMate?: boolean
  /** How long to wait for the first mark after arriving (lazy screens, the my-mates pour). */
  waitMs?: number
}

export type TourContext = {
  /** The first mate (detail and practice call). */
  mateId: string
  features: Record<TourFeature, boolean>
  /** This browser can open a 미니 모드 window (mini-mode.ts `miniModeKind`); omitted: it can. */
  pip?: boolean
  /** Its 미니 모드 is Safari's 미니 모드(보기 전용) (a picture of the call, nothing to press in it). */
  pipViewOnly?: boolean
}

/** The mate's face on the practice call, in fractions of her figure's box: what the mascot keeps clear, and what a press reacts to. */
export const MATE_FACE_AREA = { left: 0.29, top: 0.2, right: 0.73, bottom: 0.72 } as const

/**
 * The practice call: the mascot never covers the dock, the chat or the mate's face (the portrait fills the stage; her
 * face is the middle of it), nor the 「나」 tile, the 친밀도 card (top left) and her line.
 */
/** On a phone-width window nothing fits clear of everything: the guide then rather covers the dock's edge or the line than the face. */
const FACE_AVOID_WEIGHT = 6
const CALL_AVOID: readonly TourAvoid[] = [
  { selector: '[data-tour="call-dock"] .connection-controls' },
  { selector: '#tour-call-chat' },
  { selector: '[data-tour="call-mate"] .connection-mate-figure', area: MATE_FACE_AREA, weight: FACE_AVOID_WEIGHT },
  { selector: '[data-tour="call-self"]' },
  { selector: '[data-tour="call-affinity"]' },
  { selector: '[data-tour="call-line"]' },
]

/** 「매일 출석하면 1,500 크레딧을 받아요.」 — the amount is the attendance rule's (attendance-config.ts). */
export const ATTENDANCE_NOTE = `매일 출석하면 ${DAILY_ATTENDANCE_CREDIT.toLocaleString('en-US')} 크레딧을 받아요.`

export const TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'home-mates', screen: 'home', pose: 'waving',
    marks: [{ targets: ['[data-tour="mate-card"]'] }],
    title: '나만의 메이트를 선택해요',
    say: '서로 다른 매력을 가진 메이트 중 마음에 드는 친구를 만나 보세요.',
  },
  {
    id: 'call-chat', screen: 'call', pose: 'pointing', waitMs: 6000, avoid: CALL_AVOID, narrow: true, tapMate: true,
    // The chat's input and the mate together (her reaction, and her line in the box under her face, must be seen crisp).
    marks: [{ targets: ['[data-tour="call-mate"]'] }, { targets: ['[data-tour="call-composer"]'] }],
    title: '자유롭게 대화를 나눠요',
    say: '메이트는 함께 나눈 이야기를 기억해요. 사소한 일상부터 고민까지, 둘만의 이야기를 만들어 보세요.',
    hint: '메이트를 눌러 보세요',
  },
  {
    id: 'call-minimode', screen: 'call', pose: 'explaining', waitMs: 6000, avoid: CALL_AVOID, narrow: true,
    // The 미니 모드 button; in a narrow window the dock folds it into 「추가 도구」, which is lit instead.
    marks: [{ targets: ['[data-tour="call-dock"] [data-action="pip"]', '[data-tour="call-dock"] [data-action="more"]', '[data-tour="call-dock"] .connection-controls'] }],
    title: '작은 화면으로 언제든 함께해요',
    say: '공부할 때도, 작업할 때도! 미니 모드를 켜면 다른 화면에서도 메이트를 곁에 둘 수 있어요.',
    sayWithoutPip: '공부할 때도, 작업할 때도! 미니 모드는 Chrome·Edge·Safari에서 쓸 수 있어요.',
    sayViewOnlyPip: '공부할 때도, 작업할 때도! Safari에서는 미니 모드가 보기 전용 작은 창으로 열려 메이트를 곁에 둘 수 있어요.',
  },
  {
    id: 'my-mates', screen: 'my-mates', pose: 'wink', waitMs: 9000,
    // 친밀도 카드와 세계관 로드맵 (one card); without the feature: the time together and the recent capsules.
    marks: [
      { targets: ['[data-tour="my-mates-affinity"]'], feature: 'affinity' },
      { targets: ['[data-tour="my-mates-total"]'], unless: 'affinity' },
      { targets: ['[data-tour="my-mates-recent"]'], unless: 'affinity' },
    ],
    title: '메이트와 조금씩 가까워져요',
    say: '함께하는 시간이 늘어날수록 메이트의 새로운 모습과 일상을 하나씩 만나 볼 수 있어요.',
    titleWithout: '함께한 시간을 모아 봐요',
    sayWithout: '함께한 시간은 캡슐로 쌓여요. 최근 캡슐에서 연결별 기록을 열어 볼 수 있어요.',
  },
  {
    id: 'outro', screen: 'outro', pose: 'cheer', marks: [],
    title: '준비 끝!',
    say: '이제 메이트를 만나러 가 볼까요?',
    notes: [ATTENDANCE_NOTE, '프로필과 설정은 오른쪽 위 아바타에서 바꿀 수 있어요.'],
  },
]

/** The screen's address for a step (the controller adds `tour=<id>`). */
export function stepPath(step: TourStep, context: TourContext): string {
  switch (step.screen) {
    case 'home':
    case 'outro':
      return '/'
    case 'call':
      return `/tour/call/${context.mateId}`
    case 'my-mates':
      return `/mates/me?mate=${context.mateId}`
  }
}

/**
 * The steps this build shows: marks behind a flag that is off go (production), and such a step speaks its
 * `titleWithout` / `sayWithout` lines (marks lit `unless` the flag is on take their place). A step left with no marks
 * (all flagged off) goes too. Without 미니 모드 (`pip: false`) a step speaks its `sayWithoutPip` line; with Safari's
 * view-only one (`pipViewOnly`), its `sayViewOnlyPip` line.
 */
export function tourSteps(context: TourContext, script: readonly TourStep[] = TOUR_STEPS): TourStep[] {
  return script.flatMap((step) => {
    const shown = context.pip === false && step.sayWithoutPip ? { ...step, say: step.sayWithoutPip }
      : context.pip !== false && context.pipViewOnly && step.sayViewOnlyPip ? { ...step, say: step.sayViewOnlyPip }
        : step
    const marks = shown.marks.filter((mark) => (!mark.feature || context.features[mark.feature]) && (!mark.unless || !context.features[mark.unless]))
    if (shown.marks.length && !marks.length) return []
    const withoutFeature = shown.marks.some((mark) => mark.feature && !context.features[mark.feature])
    if (!withoutFeature) return [{ ...shown, marks }]
    return [{ ...shown, marks, title: shown.titleWithout ?? shown.title, say: shown.sayWithout ?? shown.say }]
  })
}

export function tourHref(step: TourStep, context: TourContext): string {
  const path = stepPath(step, context)
  return `${path}${path.includes('?') ? '&' : '?'}tour=${step.id}`
}

/** Where 「그만보기」 returns to: the screen the tour was opened from (kept for this tab). */
export const TOUR_ORIGIN_KEY = 'capsule-tour-origin'
