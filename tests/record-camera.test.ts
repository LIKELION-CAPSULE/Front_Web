import assert from 'node:assert/strict'
import test from 'node:test'
import { report } from '../src/features/backend/adapters.ts'
import { normalizeFocusTotals, recordCameraSeconds } from '../src/features/session/focus.ts'
import type { ReportResponse } from '../src/shared/api/types.ts'

const dto = (totals: Pick<ReportResponse, 'cameraOnSeconds' | 'presentSeconds'>): ReportResponse => ({
  connectionId: 41, startedAt: '2026-12-02T10:00:00+09:00', endedAt: '2026-12-02T10:30:00+09:00', endType: 'NORMAL',
  connectedSeconds: 1800, awaySeconds: 0, returnCount: 0, messageCount: 3, mate: { id: 1, name: '채린' }, ...totals,
})

// Production 2026-12-02: a call with the camera off showed 「카메라 0분 · 0%」. The hang-up (DemoProvider finishSession)
// keeps this browser's measurement even when it measured nothing, and the old check only asked whether it was there.
test('a camera-off call is 「카메라 꺼짐」 even with this browser\'s empty measurement', () => {
  const record = report(dto({ cameraOnSeconds: 0, presentSeconds: 0 }))
  record.cameraFocus = normalizeFocusTotals({ observedMs: 0, focusedMs: 0, returns: 0 })
  // What the record page did before: a truthy empty measurement → 0 seconds → 「카메라 0분 · 0%」.
  assert.equal(record.cameraFocus ? 0 : null, 0)
  assert.equal(recordCameraSeconds(record), null)
})

// The same record opened on another device or browser has no local measurement: the server's totals decide.
test('another browser shows the camera time the server counted (no local measurement)', () => {
  const record = report(dto({ cameraOnSeconds: 1500, presentSeconds: 1380 }))
  assert.equal(record.cameraFocus, undefined)
  assert.equal(recordCameraSeconds(record), 1380)
})

test('this browser\'s measurement refines the seconds only when it measured something', () => {
  const record = report(dto({ cameraOnSeconds: 1500, presentSeconds: 1380 }))
  record.cameraFocus = { observedMs: 1_500_000, focusedMs: 1_400_000, returns: 1 }
  assert.equal(recordCameraSeconds(record), 1400)
  record.cameraFocus = { observedMs: 0, focusedMs: 0, returns: 0 }
  assert.equal(recordCameraSeconds(record), 1380)
})

test('camera on with no face seen is a real 0; a server without the totals falls back to the measurement', () => {
  assert.equal(recordCameraSeconds(report(dto({ cameraOnSeconds: 600, presentSeconds: 0 }))), 0)
  // presentSeconds alone (no cameraOnSeconds): a face seen means the camera was on.
  assert.equal(recordCameraSeconds(report(dto({ presentSeconds: 120 }))), 120)
  // (22 · 23 always send presentSeconds — the adapter refuses a report without it — so this is a stored older record.)
  const old = report(dto({ presentSeconds: 0 }))
  delete old.serverReport!.presentSeconds
  assert.equal(recordCameraSeconds(old), null)
  old.cameraFocus = { observedMs: 60_000, focusedMs: 30_000, returns: 0 }
  assert.equal(recordCameraSeconds(old), 30)
})

test('a local record (no server report) uses its own measurement, none or empty → 꺼짐', () => {
  const local = { ...report(dto({ presentSeconds: 0 })), serverReport: undefined }
  assert.equal(recordCameraSeconds(local), null)
  local.cameraFocus = { observedMs: 0, focusedMs: 0, returns: 0 }
  assert.equal(recordCameraSeconds(local), null)
  local.cameraFocus = { observedMs: 10_000, focusedMs: 8_000, returns: 0 }
  assert.equal(recordCameraSeconds(local), 8)
})
