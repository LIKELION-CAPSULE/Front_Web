import { formatCapsuleShortDate, partOfDay } from '@/features/mates/capsule-jar/capsule-jar-data'
import { duration } from '@/shared/lib/format'
import { capsulesForConnection } from '@/features/mates/capsule-jar/capsule-floor-layout'
import type { CapsuleJarTheme, CapsuleRecord } from '@/features/mates/capsule-jar/capsule-jar-types'
import { capsuleBandTheme } from '@/features/mates/capsule-jar/capsule-jar-theme'
import { capsuleBand } from '@/features/mates/capsule-jar/capsule-moments'
import { CapsuleGlyph } from './game-glyphs'
import './capsule-slot.css'

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'] as const
const seoulDate = (timestamp: number) => {
  const shifted = new Date(timestamp + 9 * 3_600_000)
  return { year: shifted.getUTCFullYear(), weekday: WEEKDAY[shifted.getUTCDay()]!, hour: shifted.getUTCHours() }
}

/**
 * One connection as a row: its capsules' tint, 「11.30 (월) · 저녁」, the keepsake and NEW tags, 「50분 · 캡슐 5개」.
 * 내 메이트 「최근 캡슐」 (MateTimeColumn) and the 「전체 보기」 list (CapsuleJar) share it. A connection
 * of another year than `thisYear` shows its year first (the list reaches back further than the recent rows).
 */
export function CapsuleSlot({
  connection,
  theme,
  keepsakeHours,
  isNew = false,
  pointed = false,
  thisYear,
  onOpen,
  onPoint,
}: {
  connection: CapsuleRecord
  theme: CapsuleJarTheme
  keepsakeHours?: number
  isNew?: boolean
  pointed?: boolean
  /** The Seoul year now (the list passes it): a row of another year shows its year. */
  thisYear?: number
  onOpen: () => void
  /** Pointer / focus on the row (true) or off it (false). */
  onPoint?: (on: boolean) => void
}) {
  const { year, weekday, hour } = seoulDate(connection.startedAt)
  const badgeCount = Number(Boolean(keepsakeHours)) + Number(isNew)
  const count = capsulesForConnection(connection.durationSeconds)
  const otherYear = thisYear !== undefined && year !== thisYear
  return (
    <button
      type="button"
      className="mate-game-slot"
      data-pointed={pointed ? 'true' : undefined}
      data-badges={badgeCount > 0 ? badgeCount : undefined}
      onClick={onOpen}
      onPointerEnter={() => onPoint?.(true)}
      onPointerLeave={() => onPoint?.(false)}
      onFocus={() => onPoint?.(true)}
      onBlur={() => onPoint?.(false)}
    >
      <span className="mate-game-slot-item" aria-hidden="true">
        {/* The connection's capsules' own tint (its time band). */}
        <CapsuleGlyph theme={capsuleBandTheme(theme, capsuleBand(connection))} size={26} />
      </span>
      <span className="mate-game-slot-text">
        <span className="mate-game-slot-date">
          {otherYear && `${year}.`}
          {formatCapsuleShortDate(connection.startedAt)}
          <span className="mate-game-slot-weekday"> ({weekday})</span>
          <span className="mate-game-slot-part"> · {partOfDay(hour)}</span>
        </span>
        <span className="mate-game-slot-end">
          {keepsakeHours ? <span className="mate-game-keepsake">{`기념 ${keepsakeHours}시간`}</span> : null}
          {isNew && (
            <span className="mate-game-new">
              NEW<span className="sr-only"> 새 캡슐</span>
            </span>
          )}
          <span className="mate-game-slot-time">
            {duration(connection.durationSeconds)}
            <span className="mate-game-slot-count"> · 캡슐 {count}개</span>
          </span>
        </span>
      </span>
    </button>
  )
}
