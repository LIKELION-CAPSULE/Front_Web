import type { FocusTotals, StudyRecord } from '../demo/types.ts'

const nonnegative = (value: unknown) => typeof value === 'number' && Number.isFinite(value)
  ? Math.max(0, value) : 0

export function normalizeFocusTotals(value: FocusTotals | undefined): FocusTotals {
  const observedMs = nonnegative(value?.observedMs)
  return {
    observedMs,
    focusedMs: Math.min(observedMs, nonnegative(value?.focusedMs)),
    returns: Math.floor(nonnegative(value?.returns)),
  }
}

export function focusPercent(focused: number, observed: number): number | null {
  return observed > 0 ? Math.round(Math.max(0, Math.min(1, focused / observed)) * 1000) / 10 : null
}

/** Legacy samples already partition their entire study time into focus/away. */
export function focusMeasuredSeconds(record: StudyRecord) {
  if (record.cameraFocus) return normalizeFocusTotals(record.cameraFocus).observedMs / 1000
  if (record.serverReport) return 0
  return record.observedSeconds === undefined ? record.studySeconds
    : Math.min(nonnegative(record.studySeconds), nonnegative(record.observedSeconds))
}

export function focusDetectedSeconds(record: StudyRecord) {
  if (record.cameraFocus) return normalizeFocusTotals(record.cameraFocus).focusedMs / 1000
  return record.serverReport ? 0 : Math.min(focusMeasuredSeconds(record), nonnegative(record.focusSeconds))
}

export function recordFocusPercent(record: StudyRecord) {
  return focusPercent(focusDetectedSeconds(record), focusMeasuredSeconds(record))
}

/**
 * The connection record's camera time (「카메라 23분 · 92%」), or null for 「카메라 꺼짐」. A server record decides by its
 * own totals (22 · 23 `cameraOnSeconds` · `presentSeconds`), so a call without the camera is 「꺼짐」 even though this
 * browser kept an empty measurement (`observedMs` 0), and the same record on another device or browser (no local
 * measurement) still shows the camera time the server counted. This browser's measurement only refines the seconds when
 * it measured something (`observedMs` > 0). A server record without either total falls back to that measurement.
 */
export function recordCameraSeconds(record: StudyRecord): number | null {
  const local = record.cameraFocus ? normalizeFocusTotals(record.cameraFocus) : null
  const measured = local && local.observedMs > 0 ? local.focusedMs / 1000 : null
  const report = record.serverReport
  if (!report) return measured
  const known = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : null
  const cameraOn = known(report.cameraOnSeconds)
  const present = known(report.presentSeconds)
  // The camera was on: the server counted camera time (or, with no camera total, a face seen).
  const on = cameraOn !== null ? cameraOn > 0 : present !== null && present > 0
  if (on) return measured ?? present ?? 0
  return cameraOn === null && present === null ? measured : null
}
