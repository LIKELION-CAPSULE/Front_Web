/**
 * Where attendance comes from — the one switch between the attendance API and the server as it was before it.
 *
 * - `'attendance-api'` (now; the backend deployed it 2026-11-29, checked against the live OpenAPI): `GET /attendance` →
 *   `{ checkedToday, cycleDay, cycleLength, totalDays, rewardPerDay }`, `POST /attendance/check-in` → 201
 *   `{ granted, cycleDay, credits }` (409 `ALREADY_CHECKED_IN` or `ATTENDANCE_COMPLETED`; docs/BACKEND_API.md 52 · 53).
 *   The 33 summary still carries `attendanceGrantedNow`: should the server still grant the day on its first credit
 *   read, the check-in answers 409 `ALREADY_CHECKED_IN` and the path simply shows today done (attendance-service.ts).
 * - `'credits'` (before 2026-11-29; kept to switch back): the server grants the day's 1,500 itself on the day's first
 *   credit read (docs/BACKEND_API.md 4.5). Days come from 34 `filter=ATTENDANCE`, today also from the
 *   `attendanceGrantedNow` flag; the button plays receiving the 1,500 that is already in the balance.
 */
export type AttendanceSource = 'credits' | 'attendance-api'

export const ATTENDANCE_SOURCE: AttendanceSource = 'attendance-api'

/** QA only (development, local mock and UI review): `sessionStorage['capsule-attendance-source'] = 'credits'` (or `'attendance-api'`). */
export const ATTENDANCE_SOURCE_QA_KEY = 'capsule-attendance-source'

export function attendanceSource(): AttendanceSource {
  if (import.meta.env?.DEV) {
    try {
      const value = globalThis.sessionStorage?.getItem(ATTENDANCE_SOURCE_QA_KEY)
      if (value === 'attendance-api' || value === 'credits') return value
    } catch { /* Storage blocked: the switch above. */ }
  }
  return ATTENDANCE_SOURCE
}
