/**
 * Local dummy (`VITE_DATA_SOURCE=mock`) record patterns for QA of the records page.
 * Dates are always generated relative to "today" in Seoul, so the current week/month/year never goes stale.
 * Development only: imported by the local demo store, which production never loads.
 */

export const recordPatterns = ['steady', 'light', 'returning', 'night', 'long', 'firstWeek', 'stress', 'shortOnly', 'busyDay', 'none'] as const
export type RecordPattern = (typeof recordPatterns)[number]

export const recordPatternLabels: Record<RecordPattern, string> = {
  steady: '이번 주 꾸준함(5일 이상)',
  light: '이번 주 1~2번',
  returning: '이번 주 0번(지난주는 있음)',
  night: '밤에 주로 만남',
  long: '한 번에 오래(2시간 이상)',
  firstWeek: '처음 시작한 주',
  stress: '올해 매일(성능 측정용)',
  shortOnly: '60초 미만 연결만 있는 날 포함',
  busyDay: '하루 6번 이상 만난 날 포함(연결 목록)',
  none: '기록 없음',
}

export function isRecordPattern(value: unknown): value is RecordPattern {
  return typeof value === 'string' && (recordPatterns as readonly string[]).includes(value)
}

export type PatternSession = { id: number; startedAt: number; endedAt: number; seconds: number }

const DAY = 86_400_000
const SEOUL_OFFSET = 9 * 3_600_000
/** Generated ids live far above locally finished sessions (992001+) and change whenever a slot's time changes. */
export const PATTERN_ID_BASE = 900_000_000

/** [days ago, start "HH:MM" in Seoul, minutes] */
type Slot = readonly [daysAgo: number, start: string, minutes: number]

function seoulToday(now: number) {
  const shifted = new Date(now + SEOUL_OFFSET)
  const midnight = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - SEOUL_OFFSET
  /** 0 = Monday … 6 = Sunday, the same week start as the records page. */
  const weekday = (shifted.getUTCDay() + 6) % 7
  return { midnight, weekday }
}

function slots(pattern: RecordPattern, weekday: number, dayOfYear: number): Slot[] {
  const w = weekday
  const evening = ['19:00', '19:40', '20:10', '18:30', '20:40', '19:20', '18:50']
  const minutes = [40, 55, 70, 85, 100, 65, 45]
  switch (pattern) {
    case 'steady': {
      // Every day for ~two weeks (one gap), today in the morning so it is usually already over. The starts cover all
      // five time bands (my-mates capsules are tinted by band), with night and dawn well under the 「late」 share.
      const mixed = ['19:00', '13:30', '20:10', '05:40', '20:40', '22:10', '09:20']
      const list: Slot[] = [[0, '07:10', 50]]
      for (let d = 1; d <= 12; d++) if (d !== 9) list.push([d, mixed[d % 7]!, minutes[d % 7]!])
      return list
    }
    case 'light': {
      // This week: 1–2 connections, never on consecutive days with last week (keeps the streak short).
      const list: Slot[] = w === 0 ? [[0, '07:30', 50]] : [[1, '20:00', 75]]
      if (w >= 3) list.push([3, '19:30', 50])
      for (const d of [w + 2, w + 4, w + 6, w + 9]) list.push([d, evening[d % 7]!, minutes[d % 7]!])
      return list
    }
    case 'returning':
      // Nothing this week; three times last week and some before.
      return [w + 2, w + 3, w + 5, w + 9, w + 11].map((d) => [d, evening[d % 7]!, minutes[d % 7]!] as const)
    case 'night': {
      // Every other day of this week, at dawn (00:40) and again late at night (22:00) — both on the same day, since a
      // day begins at midnight (the server's day rule; a dawn after the night would count on the next day and fill
      // every day); last week twice in the evening.
      const list: Slot[] = []
      for (let d = w; d >= 0; d -= 2) {
        list.push([d, '22:00', 70])
        list.push([d, '00:40', 50])
      }
      list.push([w + 2, '19:30', 60], [w + 4, '20:00', 45])
      return list
    }
    case 'long':
      // Long sessions this week (2h30, 3h10), shorter ones last week.
      return [
        [w, '09:30', 150],
        ...(w >= 2 ? [[w - 2, '14:00', 190] as const] : []),
        [w + 2, '19:30', 60],
        [w + 4, '20:00', 45],
        [w + 6, '19:00', 50],
      ]
    case 'firstWeek':
      // No history before this week's Monday.
      return [[w, '20:00', 50], ...(w >= 1 ? [[0, '07:40', 35] as const] : []), ...(w >= 3 ? [[w - 2, '19:30', 40] as const] : [])]
    case 'stress': {
      // Every day of the year so far: 1–3 connections of 20–150 minutes in every time band (board performance).
      const starts = ['01:10', '07:20', '13:30', '19:10', '22:20']
      const list: Slot[] = []
      let seed = 7
      const random = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0
        return seed / 4294967296
      }
      for (let d = 1; d <= dayOfYear; d++) {
        const count = 1 + Math.floor(random() * 3)
        const used = new Set<string>()
        for (let index = 0; index < count; index++) {
          const start = starts[Math.floor(random() * starts.length)]!
          if (used.has(start)) continue
          used.add(start)
          list.push([d, start, 20 + Math.floor(random() * 130)])
        }
      }
      return list
    }
    case 'shortOnly':
      // Today only three connections under a minute (30 s, 36 s, 42 s; the first and third are with the same mate, 72 s:
      // time, but no connection of that day); yesterday one real connection and a short one; two days ago real ones;
      // three days ago only a short one (the server counts a connection from a minute on).
      return [[0, '00:01', 0.5], [0, '00:03', 0.6], [0, '00:05', 0.7], [1, '20:00', 40], [1, '20:50', 0.5], [2, '19:00', 50], [2, '21:00', 60], [3, '22:00', 0.4], [5, '20:00', 45]]
    case 'busyDay': {
      // Yesterday seven connections (more than 38's newest five), today one; then about three weeks of one or two a day,
      // so each mate has more connections than one page of 54 (내 기록 day list, 내 메이트 「전체 보기」).
      const list: Slot[] = [[0, '07:10', 35]]
      for (const [start, length] of [['08:00', 40], ['10:00', 30], ['12:30', 45], ['14:00', 25], ['16:00', 50], ['19:00', 60], ['21:30', 40]] as const) list.push([1, start, length])
      for (let d = 2; d <= 24; d++) {
        list.push([d, evening[d % 7]!, minutes[d % 7]!])
        if (d % 3 === 0) list.push([d, '13:20', 30 + (d % 4) * 10])
      }
      return list
    }
    case 'none':
      return []
  }
}

function slotId(pattern: RecordPattern, startedAt: number) {
  let hash = 0x811c9dc5
  for (const char of `${pattern}|${startedAt}`) {
    hash ^= char.charCodeAt(0)
    hash = Math.imul(hash, 0x01000193)
  }
  return PATTERN_ID_BASE + ((hash >>> 0) % 90_000_000)
}

/** Sessions for the pattern, newest first. Slots that have not finished yet are left out. */
export function patternSessions(pattern: RecordPattern, now: number): PatternSession[] {
  const { midnight, weekday } = seoulToday(now)
  const shifted = new Date(now + SEOUL_OFFSET)
  const dayOfYear = Math.floor((midnight + SEOUL_OFFSET - Date.UTC(shifted.getUTCFullYear(), 0, 1)) / DAY)
  return slots(pattern, weekday, dayOfYear)
    .map(([daysAgo, start, minutes]) => {
      const [hour, minute] = start.split(':').map(Number) as [number, number]
      const startedAt = midnight - daysAgo * DAY + (hour * 60 + minute) * 60_000
      // Whole minutes plus a deterministic few seconds (0–54, by start), so the mock shows 「N분 M초」 like the server's
      // exact seconds do (연결 시간은 초까지, 2026-12-01).
      // A slot of a fraction of a minute (the 「under a minute」 ones) keeps its own seconds: the extra would push it past 60.
      const seconds = Number.isInteger(minutes) ? minutes * 60 + ((hour * 60 + minute + minutes) % 10) * 6 : Math.round(minutes * 60)
      return { id: slotId(pattern, startedAt), startedAt, endedAt: startedAt + seconds * 1000, seconds }
    })
    .filter((session) => session.endedAt <= now)
    .sort((a, b) => b.endedAt - a.endedAt)
}

/** Ids generated by a pattern, or by the previous fixed fixture (991001–991014). */
export function isPatternRecordId(id: string) {
  const value = Number(id)
  return value >= PATTERN_ID_BASE || (value > 991_000 && value < 991_100)
}
