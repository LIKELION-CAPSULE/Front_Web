import test from 'node:test'
import assert from 'node:assert/strict'
import { cancelledConnectionEnd } from '../src/features/mates/cancel-connection.ts'

test('a cancel during the pickup ends only the connection this click started, as CANCELLED with zero totals', () => {
  assert.deepEqual(cancelledConnectionEnd({ runningBefore: false, resumed: false }), {
    endType: 'CANCELLED', totals: { connectedSeconds: 0, presentSeconds: 0, cameraOnSeconds: 0, pipSeconds: 0 },
  })
  // A connection that was running before the click, or a resumed one, is never ended by the cancel (as before).
  assert.equal(cancelledConnectionEnd({ runningBefore: true, resumed: false }), null)
  assert.equal(cancelledConnectionEnd({ runningBefore: false, resumed: true }), null)
  assert.equal(cancelledConnectionEnd({ runningBefore: true, resumed: true }), null)
})
