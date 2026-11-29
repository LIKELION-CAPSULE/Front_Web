import type { ConnectionTotals, EndType } from '../../shared/api/types.ts'

/**
 * After 「취소」 during the pickup: the 22 /end body for the connection this click started, or `null` when it must not be
 * ended — a connection that was running before the click (this tab's or one the server reported), or one that was
 * resumed (it has `initialTotals`). The call screen never opened, so nothing was measured: zero totals, and
 * `endType: CANCELLED` (backend #253, 2026-11-28) so the server leaves it out of every count and time.
 */
export function cancelledConnectionEnd(input: { runningBefore: boolean; resumed: boolean }): { endType: EndType; totals: ConnectionTotals } | null {
  if (input.runningBefore || input.resumed) return null
  return { endType: 'CANCELLED', totals: { connectedSeconds: 0, presentSeconds: 0, cameraOnSeconds: 0, pipSeconds: 0 } }
}
