import test from 'node:test'
import assert from 'node:assert/strict'
import {
  COIN_COUNT, COIN_FLIGHT_FRAMES, COIN_FRAME_MS, FIRST_ARRIVAL_MS, FLIGHT_END_MS, coinFrame, coinFrames,
} from '../src/features/attendance/credit-fly-frames.ts'

const from = { x: 300, y: 700 }
const to = { x: 1700, y: 56 }

test('the flight is frames of 100 ms: one coin 0.6 s, three coins one frame apart 0.8 s, inside 0.6–0.9 s', () => {
  assert.equal(COIN_FRAME_MS, 100)
  assert.equal(COIN_COUNT >= 1 && COIN_COUNT <= 3, true)
  assert.equal(FIRST_ARRIVAL_MS, 600)
  assert.equal(FLIGHT_END_MS, 800)
  assert.ok(FIRST_ARRIVAL_MS >= 600 && FLIGHT_END_MS <= 900)
})

test('every coin starts at the button and ends exactly on the chip', () => {
  for (let index = 0; index < COIN_COUNT; index += 1) {
    const frames = coinFrames(from, to, index)
    assert.equal(frames.length, COIN_FLIGHT_FRAMES)
    assert.deepEqual({ x: frames[0]!.x, y: frames[0]!.y }, from)
    const last = frames[frames.length - 1]!
    assert.ok(Math.abs(last.x - to.x) < 1e-9 && Math.abs(last.y - to.y) < 1e-9)
  }
})

test('the coins keep moving toward the chip, frame after frame, and spread sideways in between', () => {
  const frames = coinFrames(from, to, 0)
  for (let step = 1; step < frames.length; step += 1) assert.ok(frames[step]!.y < frames[step - 1]!.y, `frame ${step} is nearer the chip`)
  const middle = Math.floor(COIN_FLIGHT_FRAMES / 2)
  const xs = Array.from({ length: COIN_COUNT }, (_, index) => coinFrame(from, to, index, middle).x)
  assert.equal(new Set(xs.map((x) => Math.round(x))).size, COIN_COUNT, 'the coins do not stack in the air')
})

test('a frame outside the flight is clamped to its ends', () => {
  assert.deepEqual(coinFrame(from, to, 1, -3), coinFrame(from, to, 1, 0))
  assert.deepEqual(coinFrame(from, to, 1, 99), coinFrame(from, to, 1, COIN_FLIGHT_FRAMES - 1))
})
