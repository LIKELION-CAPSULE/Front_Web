import test from 'node:test'
import assert from 'node:assert/strict'
import { MOVE_MAX_MS, MOVE_MIN_MS, moveDuration, reachProgress } from '../src/features/tour/tour-motion.ts'
import { SpotSpring } from '../src/features/tour/tour-spotlight.ts'

// The service tour's light motion (user decision 2026-11-26: 「좀 더 움직임이 자연스러우면 좋겠다」): tour-motion.ts.

const FRAME = 1000 / 60

test('a move takes 300–800 ms, longer the farther it goes', () => {
  assert.equal(moveDuration(0), MOVE_MIN_MS)
  assert.equal(moveDuration(5000), MOVE_MAX_MS)
  let last = 0
  for (const distance of [10, 60, 200, 500, 1000]) {
    const ms = moveDuration(distance)
    assert.ok(ms >= MOVE_MIN_MS && ms <= MOVE_MAX_MS, `${distance}px: ${ms} ms`)
    assert.ok(ms >= last, `${distance}px grows`)
    last = ms
  }
})

test('the progress starts and ends at rest (minimum jerk)', () => {
  assert.equal(reachProgress(0), 0)
  assert.equal(reachProgress(1), 1)
  const speed = (t: number) => (reachProgress(t + 0.001) - reachProgress(t)) / 0.001
  assert.ok(speed(0) < 0.05 && speed(0.999) < 0.05)
  assert.ok(speed(0.5) > 1.5, 'fastest in the middle')
  for (let t = 0; t < 1; t += 0.05) assert.ok(reachProgress(t + 0.05) >= reachProgress(t))
})

test('the light’s spring trails the move: a few px behind at its end, on it soon after, never past it', () => {
  for (const distance of [120, 500, 1000]) {
    const from = 100, to = 100 + distance
    const duration = moveDuration(distance)
    const spring = new SpotSpring({ left: from, top: 100, width: 200, height: 80 })
    spring.tune(duration)
    let gapAtEnd = Infinity, settledAfter = -1, past = 0
    for (let t = FRAME; t < duration + 1500; t += FRAME) {
      const left = from + (to - from) * reachProgress(Math.min(1, t / duration))
      const rest = spring.step({ left, top: 100, width: 200, height: 80 }, FRAME)
      const now = spring.now
      past = Math.max(past, now.left - to)
      if (Math.abs(t - duration) < FRAME / 2) gapAtEnd = to - now.left
      if (t >= duration && settledAfter < 0 && rest) settledAfter = t - duration
    }
    assert.ok(gapAtEnd >= 0 && gapAtEnd < 6, `${distance}px: ${gapAtEnd.toFixed(1)}px behind at the end`)
    assert.ok(settledAfter >= 0 && settledAfter <= 120, `${distance}px: at rest ${settledAfter.toFixed(0)} ms after`)
    assert.ok(past < 0.5, `${distance}px: overshoots ${past.toFixed(2)}px`)
  }
})
