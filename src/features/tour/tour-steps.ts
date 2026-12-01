/**
 * The service tour (홈 「사용법 보기」): the service's core flow only (user decision 2026-11-30) — 홈 메이트 카드 → 연습 통화
 * → 내 메이트 → 내 기록 → 홈 출석 → 마무리, 6 steps (from 11). The 캡슐 마스코트 (친구 초대 화면의 보라 후드) guides
 * instead of 채린's cursor: each step lights its marks together (the rest of the screen is blurred) and the mascot says
 * the line in a large bubble beside it. Attendance comes last: credits are what the call's modes and voice use, and it
 * ends the tour back home, where the last card is.
 *
 * Dependency-free so Node tests can check the script. The controller (ServiceTour.tsx) moves between steps and screens
 * only when the user presses 「다음」/「이전」; nothing on the real screen is pressed.
 */

export type TourScreen = 'home' | 'call' | 'my-mates' | 'records' | 'outro'

export const SCREEN_LABELS: Readonly<Record<TourScreen, string>> = {
  home: '홈',
  call: '연습 통화',
  'my-mates': '내 메이트',
  records: '내 기록',
  outro: '마무리',
}

export type TourFeature = 'affinity' | 'world'

/**
 * The mascot's pose for a step (tour-mascot.ts): `wink` (주먹) and `cheer` (만세) from the invite screen, and `pointing`,
 * `explaining`, `waving` (src/assets/tour-mascot/). A pose without its own art falls back to one of the first two.
 */
export type MascotPose = 'wink' | 'cheer' | 'pointing' | 'explaining' | 'waving'

/** One thing a step lights (all of a step's marks are lit together, as one area). */
export type TourMark = {
  /** CSS selectors tried in order; the first present element is the target. */
  targets: readonly string[]
  /** Light this box around the target instead of the target (`closest`). */
  lit?: string
  /** Hidden by a mate feature flag in production (mate-features.ts): the mark is left out when the flag is off. */
  feature?: TourFeature
}

/** A part of the screen the mascot and its bubble must not cover; `area` narrows it to a share of the element's box. */
export type TourAvoid = {
  selector: string
  area?: { left: number; top: number; right: number; bottom: number }
}

export type TourStep = {
  id: string
  screen: TourScreen
  /**
   * Lit together. The step waits for the first one (its anchor; missing in time, the step is skipped); the others are
   * lit when they are on screen. Empty: nothing lit (the outro, a card in the middle).
   */
  marks: readonly TourMark[]
  /** The mascot's line: 반말, one or two short sentences. */
  say: string
  /** A small line under it (the last card: where the settings are). */
  note?: string
  /** The line when a mark of this step is left out by its feature flag (it must not name a hidden feature). */
  sayWithout?: string
  /** The line in a browser without PIP (Safari, Firefox: no Document PiP), which must not offer it. */
  sayWithoutPip?: string
  pose?: MascotPose
  /** Kept clear by the mascot and its bubble, besides the lit area. */
  avoid?: readonly TourAvoid[]
  /** A narrower bubble (the practice call: it fits beside the mate's face). */
  narrow?: boolean
  /** How long to wait for the first mark after arriving (lazy screens, the my-mates pour, the records board). */
  waitMs?: number
}

export type TourContext = {
  /** The first mate (detail and practice call). */
  mateId: string
  features: { affinity: boolean; world: boolean }
  /** This browser can open a PIP window (document-pip.ts `pipSupported`); omitted: it can. */
  pip?: boolean
}

/**
 * The practice call: the mascot never covers the dock, the chat or the mate's face (the portrait fills the stage; her
 * face is the middle of it), nor the 「나」 tile, the 친밀도 card (top left) and her line.
 */
const CALL_AVOID: readonly TourAvoid[] = [
  { selector: '[data-tour="call-dock"] .connection-controls' },
  { selector: '#tour-call-chat' },
  { selector: '[data-tour="call-mate"] .connection-mate-figure', area: { left: 0.29, top: 0.2, right: 0.73, bottom: 0.72 } },
  { selector: '[data-tour="call-self"]' },
  { selector: '[data-tour="call-affinity"]' },
  { selector: '[data-tour="call-line"]' },
]

export const TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'home-mates', screen: 'home', pose: 'waving',
    marks: [{ targets: ['[data-tour="mate-card"]'] }],
    say: '같이 있을 메이트를 골라서 바로 연결해 봐! 영상통화처럼 곁에 있어 줄 거야.',
  },
  {
    id: 'call-talk', screen: 'call', pose: 'pointing', waitMs: 6000, avoid: CALL_AVOID, narrow: true,
    marks: [{ targets: ['[data-tour="call-dock"] .connection-controls'] }],
    say: '채팅이나 누르고 말하기로 얘기해. 미니 모드로 띄워 두면 다른 일 하면서도 같이 있고, 끝낼 땐 끊기!',
    sayWithoutPip: '채팅이나 누르고 말하기로 얘기하면 돼. 끝낼 땐 끊기!',
  },
  {
    id: 'my-mates', screen: 'my-mates', pose: 'explaining', waitMs: 9000,
    marks: [
      { targets: ['[data-tour="my-mates-total"]'] },
      { targets: ['[data-tour="my-mates-affinity"]'], feature: 'affinity' },
      { targets: ['[data-tour="my-mates-recent"]'] },
    ],
    say: '함께한 시간은 캡슐로 쌓여. 친밀도가 오르면 새 세계관이 열려!',
    sayWithout: '함께한 시간은 캡슐로 쌓여. 최근 캡슐에서 연결별 기록을 열어 봐.',
  },
  {
    id: 'records', screen: 'records', pose: 'pointing', waitMs: 8000,
    marks: [
      { targets: ['[data-tour="records-board"]'] },
      { targets: ['[data-tour="records-periods"]'] },
    ],
    say: '날짜별로 함께한 기록이 여기 남아. 날짜를 누르면 그날 기록이 열려.',
  },
  {
    id: 'home-attendance', screen: 'home', pose: 'explaining',
    marks: [{ targets: ['[data-tour="home-attendance"]'] }],
    say: '매일 출석하면 1,500 크레딧을 받아. 크레딧은 고급 대화 모드랑 메이트 음성에 써.',
  },
  {
    id: 'outro', screen: 'outro', pose: 'cheer', marks: [],
    say: '준비 끝! 이제 메이트 만나러 가 볼까?',
    note: '프로필이랑 설정은 오른쪽 위 아바타에서 바꿀 수 있어.',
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
    case 'records':
      return '/records'
  }
}

/**
 * The steps this build shows: marks behind a flag that is off go (production), and such a step speaks its
 * `sayWithout` line. A step left with no marks (all flagged off) goes too. Without PIP (`pip: false`) a step speaks
 * its `sayWithoutPip` line.
 */
export function tourSteps(context: TourContext): TourStep[] {
  return TOUR_STEPS.flatMap((step) => {
    const shown = context.pip === false && step.sayWithoutPip ? { ...step, say: step.sayWithoutPip } : step
    const marks = shown.marks.filter((mark) => !mark.feature || context.features[mark.feature])
    if (marks.length === shown.marks.length) return [shown]
    if (!marks.length) return []
    return [{ ...shown, marks, say: shown.sayWithout ?? shown.say }]
  })
}

export function tourHref(step: TourStep, context: TourContext): string {
  const path = stepPath(step, context)
  return `${path}${path.includes('?') ? '&' : '?'}tour=${step.id}`
}

/** Where 「그만보기」 returns to: the screen the tour was opened from (kept for this tab). */
export const TOUR_ORIGIN_KEY = 'capsule-tour-origin'
