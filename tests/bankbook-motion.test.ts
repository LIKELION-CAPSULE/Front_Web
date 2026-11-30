import assert from 'node:assert/strict'
import test from 'node:test'
import {
  BANKBOOK_MOTION,
  bankbookSchedule,
  cloneMotion,
  countedBalance,
  glassLeft,
  lettersShown,
  nicknameLetters,
  stepSpring,
} from '../src/features/credits/bankbook/bankbook-motion.ts'

test('the entry runs in the requested order: card, then book; the cover waits for a click', () => {
  const { cardMs, bookMs } = BANKBOOK_MOTION.timeline
  assert.ok(cardMs < bookMs)
  assert.ok(!('openMs' in BANKBOOK_MOTION.timeline))
  assert.ok(BANKBOOK_MOTION.open.peekDeg > 0 && BANKBOOK_MOTION.open.peekDeg < 45)
  assert.equal(BANKBOOK_MOTION.parallax.maxDeg, 6)
})

test('the fall springs to rest at the landing, past it once with the default damping', () => {
  const state = { value: 0, velocity: 0 }
  const { stiffness, damping } = BANKBOOK_MOTION.dropSpring
  let peak = 0
  let rest = false
  for (let frame = 0; frame < 600 && !rest; frame++) {
    rest = stepSpring(state, 1, stiffness, damping, 1 / 60)
    peak = Math.max(peak, state.value)
  }
  assert.ok(rest)
  assert.equal(state.value, 1)
  assert.ok(peak > 1, 'a little bounce')
})

test('a long frame does not blow the spring up', () => {
  const state = { value: 0, velocity: 0 }
  stepSpring(state, 1, 600, 2, 0.5)
  assert.ok(Number.isFinite(state.value) && Math.abs(state.value) < 3)
})

test('the schedule: letters after the click, the count after the last letter', () => {
  const motion = BANKBOOK_MOTION
  const schedule = bankbookSchedule(motion, 4, 2500)
  assert.equal(schedule.open, 2500)
  assert.equal(schedule.typeStart, 2500 + motion.type.afterOpenMs)
  assert.equal(schedule.typeEnd, schedule.typeStart + 3 * motion.type.charMs)
  assert.equal(schedule.countStart, schedule.typeEnd + motion.count.delayMs)
  assert.equal(schedule.countEnd, schedule.countStart + motion.count.durationMs)
  // No nickname: the count follows the cover directly.
  assert.equal(bankbookSchedule(motion, 0, 0).typeEnd, bankbookSchedule(motion, 0, 0).typeStart)
})

test('the nickname is written one letter at a time (a Hangul syllable is one)', () => {
  assert.deepEqual(nicknameLetters(' 캡슐이 '), ['캡', '슐', '이'])
  assert.equal(lettersShown(99, 100, 80, 2), 0)
  assert.equal(lettersShown(100, 100, 80, 2), 1)
  assert.equal(lettersShown(180, 100, 80, 2), 2)
  assert.equal(lettersShown(10_000, 100, 80, 2), 2)
  assert.equal(lettersShown(100, 100, 0, 5), 5)
})

test('the balance counts up from 0 (or the shown figure) to the balance', () => {
  assert.equal(countedBalance(0, 100, 900, 3500), 0)
  assert.equal(countedBalance(1000, 100, 900, 3500), 3500)
  const middle = countedBalance(550, 100, 900, 3500)
  assert.ok(middle > 1750 && middle < 3500, 'eased out')
  assert.equal(countedBalance(0, 0, 600, 2000, 3500), 3500)
  assert.equal(countedBalance(600, 0, 600, 2000, 3500), 2000)
})

test('the glass clears as the book lands', () => {
  assert.equal(glassLeft(0), 1)
  assert.equal(glassLeft(0.5), 0.5)
  assert.equal(glassLeft(1.2), 0)
})

test('the tuner edits a copy', () => {
  const copy = cloneMotion(BANKBOOK_MOTION)
  copy.landing.xDeg = 0
  assert.notEqual(BANKBOOK_MOTION.landing.xDeg, 0)
})
