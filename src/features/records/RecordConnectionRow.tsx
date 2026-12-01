import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { StudyRecord } from '@/features/demo/types'
import { focusDetectedSeconds } from '@/features/session/focus'
import { Icon } from '@/shared/ui/Icon'
import { duration } from '@/shared/lib/format'
import { capsuleDaySummary, capsuleKeepsakeLabel, type SelectedCapsuleDay } from './capsule-calendar'

/** A row's time labels: 「함께한 시간」 is left to screen readers, the camera's is 「카메라」 on screen. */
function TogetherLabel() {
  return <span className="sr-only">함께한 시간 </span>
}

export function CameraLabel() {
  return <>카메라<span className="sr-only">로 함께한 시간</span> </>
}

const timeFormat = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false })

/**
 * One connection of the selected day on /records: its start–end time, the mate, "함께한 시간" (the connection time) and
 * the camera time only when measured. (The 「최근 연결」 list that showed dates was removed 2026-11-26.)
 * Shown short as 「40분 · 카메라 25분」 (user decision 2026-11-29); screen readers still hear the full names.
 * `sample`: a connection of the tour's example records (tour-sample-records.ts) — there is no connection record behind it,
 * so the row is no link.
 */
export function RecordConnectionRow({ record, mateName, sample = false }: { record: StudyRecord; mateName?: string; sample?: boolean }) {
  const cameraSeconds = record.cameraFocus ? focusDetectedSeconds(record) : 0
  const leveledUp = Boolean(record.serverReport?.relation?.stageUp)
  const parts: ReactNode[] = []
  if (mateName) parts.push(<span key="mate">{mateName}</span>)
  parts.push(<span key="together" className="records-row-together"><TogetherLabel />{duration(record.studySeconds)}</span>)
  if (cameraSeconds > 0) parts.push(<span key="camera" className="records-row-camera"><CameraLabel />{duration(cameraSeconds)}</span>)

  const meta = (
    <span className="records-row-meta">
      <span className="records-row-when">
        {`${timeFormat.format(record.startedAt)} – ${timeFormat.format(record.endedAt)}`}
      </span>
      {parts.map((part, index) => (
        <span key={index} className="records-row-part">
          <span className="records-row-sep" aria-hidden="true">
            ·
          </span>
          {part}
        </span>
      ))}
      {leveledUp && <span className="records-row-badge">단계 상승</span>}
    </span>
  )
  if (sample) return <div className="records-row records-row--sample">{meta}</div>
  return (
    <Link to={`/connections/${record.id}`} className="records-row">
      {meta}
      <Icon name="chevron" size={16} className="records-row-chevron" />
    </Link>
  )
}

/**
 * The part of a day that 38 does not list as connections (older ones of that day): its time, no time of day and no
 * link (there is no single connection record behind it). `alone`: no connection of that day is listed, so the row is
 * the whole day (「이날 연결 합계」); otherwise it is what the listed ones leave (「그 밖의 연결 합계」).
 */
export function DayRemainderRow({ record, mateName, alone = false }: { record: StudyRecord; mateName?: string; alone?: boolean }) {
  const cameraSeconds = record.cameraFocus ? focusDetectedSeconds(record) : 0
  return (
    <div className="records-row records-row--remainder">
      <span className="records-row-meta">
        <span className="records-row-when">{alone ? '이날 연결 합계' : '그 밖의 연결 합계'}</span>
        {mateName && (
          <span className="records-row-part">
            <span className="records-row-sep" aria-hidden="true">·</span>
            <span>{mateName}</span>
          </span>
        )}
        <span className="records-row-part">
          <span className="records-row-sep" aria-hidden="true">·</span>
          <span className="records-row-together"><TogetherLabel />{duration(record.studySeconds)}</span>
        </span>
        {cameraSeconds > 0 && (
          <span className="records-row-part">
            <span className="records-row-sep" aria-hidden="true">·</span>
            <span className="records-row-camera"><CameraLabel />{duration(cameraSeconds)}</span>
          </span>
        )}
      </span>
    </div>
  )
}

const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'] as const

/**
 * The selected day's head (user feedback 2026-11-29: the one grey line did not read as that day's summary): the date
 * as a title with a small cell that repeats the selected day in the grid (its shade, the same ink ring), 「오늘」, and the
 * day's numbers as a smaller row of the summary cards' stats (label and number; only 「기념」 keeps its sparkle, icon audit #22). Changing the day plays a short
 * entrance (none under reduced motion). Visual only: screen readers hear the summary line (`aria-live`) instead.
 */
function DayHead({ day }: { day: SelectedCapsuleDay['day'] }) {
  const cameraSeconds = day.cameraSeconds
  return (
    <div className="records-day-head" aria-hidden="true" data-empty={day.sessions === 0 || undefined}>
      <p className="records-day-head-title">
        <span className="records-day-head-mark" data-level={day.level} />
        <span className="records-day-head-date">
          {day.fullLabel} <span className="records-day-head-weekday">({WEEKDAYS[day.weekday] ?? ''})</span>
        </span>
        {day.isToday && <span className="records-day-head-today">오늘</span>}
      </p>
      {day.sessions === 0 && day.shortSeconds === 0 ? (
        <p className="records-day-head-empty">이날은 기록이 없어요.</p>
      ) : day.sessions === 0 ? (
        // Only connections under a minute: their time, no count and no connection row.
        <div className="records-day-stats">
          <span className="records-day-stat">
            <span className="records-day-stat-label">함께한 시간</span>
            <span className="records-day-stat-value">{duration(day.shortSeconds)}</span>
          </span>
          {day.shortCameraSeconds > 0 && (
            <span className="records-day-stat">
              <span className="records-day-stat-label">카메라</span>
              <span className="records-day-stat-value">{duration(day.shortCameraSeconds)}</span>
            </span>
          )}
        </div>
      ) : (
        <div className="records-day-stats">
          <span className="records-day-stat">
            <span className="records-day-stat-label">함께한 시간</span>
            <span className="records-day-stat-value">{duration(day.connectionSeconds)}</span>
          </span>
          {day.connectionCount !== null && (
            <span className="records-day-stat">
              <span className="records-day-stat-label">연결</span>
              <span className="records-day-stat-value">{day.connectionCount}회</span>
            </span>
          )}
          {cameraSeconds > 0 && (
            <span className="records-day-stat">
              <span className="records-day-stat-label">카메라</span>
              <span className="records-day-stat-value">{duration(cameraSeconds)}</span>
            </span>
          )}
          {day.keepsakeHours && (
            <span className="records-day-stat records-day-stat--keepsake">
              <span className="records-day-stat-label"><Icon name="sparkle" size={13} />기념</span>
              <span className="records-day-stat-value">{capsuleKeepsakeLabel(day.keepsakeHours)}</span>
            </span>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * Selected day: its head + that day's records. The record renderer is replaceable so the my-mates
 * "캡슐 기록 카드" can be plugged in later without touching the calendar.
 */
export function CapsuleDayDetail({
  selection,
  mateNameOf,
  renderRecord,
  busy = false,
  footer,
}: {
  selection: SelectedCapsuleDay
  mateNameOf: (record: StudyRecord) => string | undefined
  renderRecord?: (record: StudyRecord) => ReactNode
  /** The day's full list is being read (54): the rows shown stay, a little dimmed, until it replaces them. */
  busy?: boolean
  /** Under the rows: 「더 보기」 and the list's state (RecordsPage). */
  footer?: ReactNode
}) {
  const { day, records } = selection
  return (
    <div className="records-day-detail" data-selected-day={day.key}>
      {/* Keyed by the day, so a new day plays the head's entrance. */}
      <DayHead key={day.key} day={day} />
      <p className="sr-only" aria-live="polite" data-selected-day-summary>
        {capsuleDaySummary(day)}
      </p>
      {records.length > 0 && (
        <ul className="records-row-list records-day-list" aria-busy={busy || undefined} data-records-day-busy={busy || undefined}>
          {records.map((record) => (
            <li key={record.id}>
              {renderRecord ? renderRecord(record) : <RecordConnectionRow record={record} mateName={mateNameOf(record)} />}
            </li>
          ))}
        </ul>
      )}
      {footer}
    </div>
  )
}
