import { CYCLE_DAYS, MILESTONE_DAYS } from '../attendance-config'
import '../attendance-dev.css'

/** The middle reward day (7). */
const MID_DAY = MILESTONE_DAYS[0] ?? Math.ceil(CYCLE_DAYS / 2)

/**
 * Development only: jump to any day (a day button: that many days filled, today open; 「오늘 출석 토글」 flips today) and
 * replay the check-ins worth seeing — the first step off the start, each reward day. Render it behind
 * `import.meta.env.DEV`.
 */
export function AttendanceDevPanel({ disabled, cycleDay, checkedToday, onSet, className }: {
  disabled: boolean
  cycleDay: number
  checkedToday: boolean
  onSet: (cycleDay: number, checkedToday: boolean) => Promise<void>
  className?: string
}) {
  return (
    <details className={className ? `att-dev ${className}` : 'att-dev'}>
      <summary>DEV</summary>
      <p>완료 {cycleDay}일 · 오늘 {checkedToday ? '출석함' : '미출석'}</p>
      <div>
        {Array.from({ length: CYCLE_DAYS + 1 }, (_, day) => (
          <button key={day} type="button" disabled={disabled} aria-pressed={day === cycleDay} onClick={() => void onSet(day, false)}>{day}</button>
        ))}
      </div>
      <div>
        {[0, MID_DAY - 1, CYCLE_DAYS - 1].map((day) => (
          <button key={day} type="button" disabled={disabled} onClick={() => void onSet(day, false)}>{day}→{day + 1}</button>
        ))}
        <button type="button" disabled={disabled} onClick={() => void onSet(cycleDay, !checkedToday)}>오늘 출석 토글</button>
      </div>
    </details>
  )
}
