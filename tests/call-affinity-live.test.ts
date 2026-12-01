import test from 'node:test'
import assert from 'node:assert/strict'
import { affinityStart, liveAffinity, tableStageSeconds } from '../src/features/mates/call-affinity-live.ts'
import { PresenceClock } from '../src/features/backend/presence-clock.ts'

const HOUR = 3600
// The local mock's sample: stage 3 (친구), 8.5h of 10h done, 1.5h left (37 `stageProgress` 85).
const start = { stage: 3, nextLevelSeconds: 1.5 * HOUR, stageProgress: 0.85 }

test('no time earned yet: the settled value, as the my-mates card shows it', () => {
  const view = liveAffinity({ start, earnedSeconds: 0 })
  assert.equal(view.stage, 3)
  assert.equal(view.leftSeconds, 1.5 * HOUR)
  assert.ok(Math.abs(view.ratio! - 0.85) < 1e-9)
  assert.equal(view.held, false)
  assert.equal(view.top, false)
})

test('the gauge and the time left move with the seconds earned', () => {
  const a = liveAffinity({ start, earnedSeconds: 600 })
  const b = liveAffinity({ start, earnedSeconds: 1200 })
  assert.equal(a.leftSeconds, 1.5 * HOUR - 600)
  assert.equal(b.leftSeconds, 1.5 * HOUR - 1200)
  assert.ok(b.ratio! > a.ratio! && a.ratio! > 0.85)
  // 10h stage: 600s of 36000s = 1.67 points.
  assert.ok(Math.abs(a.ratio! - (0.85 + 600 / (10 * HOUR))) < 1e-6)
})

test('reaching 100% before the server says so holds at 100% and never raises the stage', () => {
  const over = liveAffinity({ start, earnedSeconds: 1.5 * HOUR + 500 })
  assert.deepEqual(over, { stage: 3, top: false, ratio: 1, leftSeconds: 0, held: true })
  const exactly = liveAffinity({ start, earnedSeconds: 1.5 * HOUR })
  assert.equal(exactly.held, true)
  assert.equal(exactly.stage, 3)
  assert.equal(liveAffinity({ start, earnedSeconds: 10 * HOUR }).stage, 3, 'however much time: still 3 until stageUp')
})

test('the server\'s stageUp raises the stage and the leftover time counts into the new one (the table\'s length)', () => {
  const view = liveAffinity({ start, earnedSeconds: 1.5 * HOUR + 3600, confirmedStage: 4 })
  assert.equal(view.stage, 4)
  assert.equal(view.held, false)
  // Stage 4 → 5 is (40 − 15)h = 25h long by the table; the leftover hour of this call is done in it.
  const span = tableStageSeconds(4)!
  assert.equal(span, 25 * HOUR)
  assert.ok(Math.abs(view.ratio! - 3600 / span) < 1e-9)
  assert.equal(view.leftSeconds, span - 3600)
})

test('a stage the server confirmed before the estimate got there starts empty (the server wins)', () => {
  const view = liveAffinity({ start, earnedSeconds: 60, confirmedStage: 4 })
  assert.equal(view.stage, 4)
  assert.equal(view.ratio, 0)
  assert.equal(view.leftSeconds, tableStageSeconds(4))
})

test('a confirmed stage never goes below the start', () => {
  assert.equal(liveAffinity({ start, earnedSeconds: 0, confirmedStage: 1 }).stage, 3)
})

test('the last stage: no gauge to move', () => {
  const top = liveAffinity({ start: { stage: 5 }, earnedSeconds: 5000 })
  assert.deepEqual(top, { stage: 5, top: true, ratio: 1, leftSeconds: null, held: false })
  const reached = liveAffinity({ start: { stage: 4, nextLevelSeconds: 100, stageProgress: 0.99 }, earnedSeconds: 500, confirmedStage: 5 })
  assert.equal(reached.top, true)
  assert.equal(reached.stage, 5)
})

test('nothing to count from (no seconds left sent): the stage only, no invented progress', () => {
  const view = liveAffinity({ start: { stage: 2 }, earnedSeconds: 900 })
  assert.deepEqual(view, { stage: 2, top: false, ratio: null, leftSeconds: null, held: false })
  assert.equal(liveAffinity({ start: { stage: 2 }, earnedSeconds: 900, confirmedStage: 3 }).stage, 3)
})

test('only the seconds left known: the start\'s own rate is used for the gauge', () => {
  const view = liveAffinity({ start: { stage: 2, nextLevelSeconds: 1000, stageProgress: 0.5 }, earnedSeconds: 500 })
  assert.equal(view.leftSeconds, 500)
  assert.ok(view.ratio! > 0.5 && view.ratio! <= 1)
})

test('bad numbers earn nothing', () => {
  for (const earned of [Number.NaN, -50, Number.POSITIVE_INFINITY * 0]) {
    assert.equal(liveAffinity({ start, earnedSeconds: earned }).leftSeconds, 1.5 * HOUR)
  }
})

test('the gauge never goes backwards as seconds are added', () => {
  let last = -1
  for (let seconds = 0; seconds <= 1.5 * HOUR + 100; seconds += 97) {
    const { ratio } = liveAffinity({ start, earnedSeconds: seconds })
    assert.ok(ratio! >= last)
    last = ratio!
  }
})

test('the start: 37 is taken as settled (the adapter seconds left and 0–1 progress), only for the stage this call started in', () => {
  const settled = { stage: 3, nextLevelSeconds: 5400, stageProgress: 0.85 }
  assert.deepEqual(affinityStart({ settled, callStartStage: 3, loaded: true }), { stage: 3, nextLevelSeconds: 5400, stageProgress: 0.85 })
  assert.deepEqual(affinityStart({ settled, callStartStage: undefined, loaded: true }), { stage: 3, nextLevelSeconds: 5400, stageProgress: 0.85 }, 'a resume has no 16 relation')
  assert.equal(affinityStart({ settled, callStartStage: 2, loaded: true }), null, 'another stage: 37 is not this call\'s start')
  assert.equal(affinityStart({ settled, callStartStage: 3, loaded: false }), null, 'not read yet')
})

test('the start of a mate never met: the very beginning of stage 1; a later stage with nothing listed is unknown', () => {
  assert.deepEqual(affinityStart({ settled: undefined, callStartStage: 1, loaded: true }), { stage: 1, nextLevelSeconds: 3600, stageProgress: 0 })
  assert.deepEqual(affinityStart({ settled: null, callStartStage: undefined, loaded: true }), { stage: 1, nextLevelSeconds: 3600, stageProgress: 0 })
  assert.equal(affinityStart({ settled: undefined, callStartStage: 3, loaded: true }), null)
  const first = liveAffinity({ start: affinityStart({ settled: undefined, callStartStage: 1, loaded: true })!, earnedSeconds: 1800 })
  assert.equal(first.ratio, 0.5)
})

test('seconds or progress missing in 37 stay unknown (never zero)', () => {
  assert.deepEqual(affinityStart({ settled: { stage: 2, nextLevelSeconds: null, stageProgress: undefined }, callStartStage: 2, loaded: true }), { stage: 2, nextLevelSeconds: null, stageProgress: null })
})

test('gauge valuetext: percent with what it counts to (the card hides that line on a narrow stage)', async () => {
  const { affinityValueText } = await import('../src/features/mates/call-affinity-text.ts')
  assert.equal(affinityValueText(85, { held: false, leftSeconds: 5400 }, '친한 친구'), '85%, 친한 친구까지 1시간 30분 남음')
  assert.equal(affinityValueText(85, { held: false, leftSeconds: 30 }, null), '85%, 다음 단계까지 1분 미만 남음')
  assert.equal(affinityValueText(100, { held: true, leftSeconds: 0 }, '친구'), '100%, 곧 단계가 올라요')
  assert.equal(affinityValueText(40, { held: false, leftSeconds: null }, '친구'), '40%')
})

// The call card feeds `connectedSeconds` (the server counts affinity by it since 2026-12-01, #346 · #347), not presentSeconds.
test('camera off: presentSeconds stays 0 but connectedSeconds moves the card, and 100% still holds', () => {
  const clock = new PresenceClock()
  const epoch = Date.parse('2026-12-01T01:00:00Z')
  for (let second = 0; second <= 600; second += 10) clock.sample(second, epoch + second * 1000, 'off')
  const totals = clock.totals(600)
  assert.equal(totals.presentSeconds, 0)
  assert.equal(totals.connectedSeconds, 600)
  const before = liveAffinity({ start, earnedSeconds: 0 })
  const after = liveAffinity({ start, earnedSeconds: totals.connectedSeconds })
  assert.ok(after.ratio! > before.ratio!, 'the gauge rises with the camera off')
  assert.equal(after.leftSeconds, 1.5 * HOUR - 600)
  assert.equal(liveAffinity({ start, earnedSeconds: totals.presentSeconds }).ratio, before.ratio, 'presentSeconds would have stood still')
  // Past the end of the stage the card stops at 100% and waits for 21 `stageUp`.
  const long = clock.totals(1.5 * HOUR + 600)
  assert.deepEqual(liveAffinity({ start, earnedSeconds: long.connectedSeconds }), { stage: 3, top: false, ratio: 1, leftSeconds: 0, held: true })
})

// Production bug (review 2026-12-02): the first connection with a mate, resumed (17) in a new tab, had no confirmed stage
// (17 sends no relation, 37 lists none yet, nothing in this tab's storage), so the card was gated off for the whole call
// although `affinityStart` gives the start of stage 1.
test('callAffinityView: a first connection resumed in a new tab shows the card from the stage-1 base', async () => {
  const { callAffinityView } = await import('../src/features/mates/call-affinity-live.ts')
  const { callIntimacy, callIntimacyStart } = await import('../src/features/mates/call-intimacy.ts')
  const base = affinityStart({ settled: undefined, callStartStage: undefined, loaded: true })
  const relation = callIntimacy(callIntimacyStart(null, undefined), null)
  assert.equal(relation, null)
  const view = callAffinityView({ connected: true, relation, base, earnedSeconds: 600 })
  assert.ok(view)
  assert.equal(view.stage, 1)
  assert.ok(view.ratio !== null && view.ratio > 0)
  // Nothing to count from and no stage: no card; no connection: no card.
  assert.equal(callAffinityView({ connected: true, relation: null, base: null, earnedSeconds: 600 }), null)
  assert.equal(callAffinityView({ connected: false, relation: null, base, earnedSeconds: 600 }), null)
  // With a confirmed stage it is what it was: the base, else that stage alone.
  assert.deepEqual(callAffinityView({ connected: true, relation: { stage: 2 }, base: null, earnedSeconds: 0 }), liveAffinity({ start: { stage: 2 }, earnedSeconds: 0, confirmedStage: 2 }))
})
