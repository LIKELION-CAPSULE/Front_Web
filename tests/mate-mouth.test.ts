import assert from 'node:assert/strict'
import test from 'node:test'
import { MOUTH_CLOSED_AT, easeMouth, faceWithoutMouth, mouthTargets } from '../src/features/mate-render/mate-mouth.ts'

const defaults = { mouthOpen: 0, mouthForm: 0, mouthWide: 0 }
/** The model's 행복 (happy): a half-open smile (local-assets/chaerin-v3/model/model.json, 2026-12-01). */
const happy = { eyeSmile: 1, mouthForm: 1, mouthOpen: 0.4, cheek: 0.45 }
const sulky = { eyeOpenL: 0.8, mouthForm: -0.35, mouthWide: -0.3 }

test('while talking the mouth is the talk motion over a closed, flat mouth: 「O」·「o」 only, never a smile', () => {
  assert.deepEqual(mouthTargets('talking', happy, defaults), { mouthOpen: 0, mouthForm: 0, mouthWide: 0 })
  assert.deepEqual(mouthTargets('talking', sulky, defaults), { mouthOpen: 0, mouthForm: 0, mouthWide: -0.3 })
})

test('after talking the mouth closes; the face\'s own smile/frown comes back only once it has closed', () => {
  assert.deepEqual(mouthTargets('after', happy, defaults, 0.4), { mouthOpen: 0, mouthForm: 0, mouthWide: 0 }, 'still open: no open smile on the way shut')
  assert.deepEqual(mouthTargets('after', happy, defaults, MOUTH_CLOSED_AT), { mouthOpen: 0, mouthForm: 1, mouthWide: 0 }, 'closed: a closed smile, not happy\'s half-open one')
  assert.deepEqual(mouthTargets('after', sulky, defaults), { mouthOpen: 0, mouthForm: -0.35, mouthWide: -0.3 })
  assert.deepEqual(mouthTargets('after', {}, { mouthOpen: 0, mouthForm: 0.1, mouthWide: 0.2 }), { mouthOpen: 0, mouthForm: 0.1, mouthWide: 0.2 }, 'neutral: the model defaults, not a talk motion\'s stale start value')
  assert.deepEqual(mouthTargets('after', { mouthForm: 'x', mouthWide: Number.NaN }, {}), { mouthOpen: 0, mouthForm: 0, mouthWide: 0 })
})

test('the face without its mouth is a copy without mouthOpen/mouthForm (the model\'s table is untouched)', () => {
  const face = { ...happy }
  assert.deepEqual(faceWithoutMouth(face), { eyeSmile: 1, cheek: 0.45 })
  assert.deepEqual(face, happy)
  assert.deepEqual(faceWithoutMouth(sulky), { eyeOpenL: 0.8, mouthWide: -0.3 })
})

test('the mouth eases (no jump), reaches the target, and a long frame gap is capped', () => {
  const step = easeMouth(0.4, 0, 1 / 60)
  assert.ok(step < 0.4 && step > 0.3)
  let value = 0.4
  for (let i = 0; i < 18; i++) value = easeMouth(value, 0, 1 / 60)
  assert.ok(value < MOUTH_CLOSED_AT, 'shut (closed enough for the smile to return) in 0.3 s')
  for (let i = 0; i < 30; i++) value = easeMouth(value, 0, 1 / 60)
  assert.equal(value, 0, 'settled exactly within 0.8 s')
  assert.equal(easeMouth(0.4, 0, 5), easeMouth(0.4, 0, 0.1))
  assert.equal(easeMouth(0.4, 0, -1), 0.4)
})
