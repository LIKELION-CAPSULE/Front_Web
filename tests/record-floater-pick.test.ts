import assert from 'node:assert/strict'
import test from 'node:test'
import {
  FLOATER_CAPSULES,
  FLOATER_HEART,
  FLOATER_LARGE_OBJECTS,
  FLOATER_SMALL,
  LEVELUP_FLOATER_SLOTS,
  RECORD_FLOATER_SLOTS,
  pickRecordFloaters,
  seededRandom,
} from '../src/features/reports/record-floater-pick.ts'

const SEEDS = Array.from({ length: 400 }, (_, index) => String(9000 + index))
const inGroup = (group: readonly string[]) => (piece: string) => group.includes(piece)

test('the seeded generator repeats for the same seed and differs between seeds', () => {
  const a = seededRandom('9001')
  const b = seededRandom('9001')
  const first = Array.from({ length: 5 }, a)
  assert.deepEqual(Array.from({ length: 5 }, b), first)
  assert.notDeepEqual(Array.from({ length: 5 }, seededRandom('9002')), first)
  for (const value of first) assert.ok(value >= 0 && value < 1)
})

test('the same connection id gives the same set, in both states', () => {
  for (const levelUp of [false, true]) {
    assert.deepEqual(pickRecordFloaters('9001', levelUp), pickRecordFloaters('9001', levelUp))
  }
  const sets = new Set(SEEDS.slice(0, 20).map((seed) => pickRecordFloaters(seed, false).map(({ piece }) => piece).join()))
  assert.ok(sets.size > 10, `only ${sets.size} different sets for 20 records`)
})

test('every slot is filled, no picture twice, large and small pictures in their own slots', () => {
  for (const levelUp of [false, true]) {
    for (const seed of SEEDS) {
      const placed = pickRecordFloaters(seed, levelUp)
      assert.equal(placed.length, (levelUp ? LEVELUP_FLOATER_SLOTS : RECORD_FLOATER_SLOTS).length)
      const pieces = placed.map(({ piece }) => piece)
      assert.equal(new Set(pieces).size, pieces.length, `duplicate in ${seed}: ${pieces}`)
      for (const { slot, piece } of placed) {
        assert.equal(slot.kind === 'small', inGroup(FLOATER_SMALL)(piece), `${piece} in a ${slot.kind} slot`)
      }
    }
  }
})

test('a regular record has eight to ten pictures: one or two capsules, three large objects, the heart when there is room', () => {
  for (const seed of SEEDS) {
    const pieces = pickRecordFloaters(seed, false).map(({ piece }) => piece)
    assert.ok(pieces.length >= 8 && pieces.length <= 10)
    const capsules = pieces.filter(inGroup(FLOATER_CAPSULES)).length
    const objects = pieces.filter(inGroup(FLOATER_LARGE_OBJECTS)).length
    assert.ok(capsules >= 1 && capsules <= 2, `${seed}: ${capsules} capsules`)
    assert.ok(objects >= 2 && objects <= 3, `${seed}: ${objects} objects`)
    assert.equal(pieces.includes(FLOATER_HEART), capsules === 1)
  }
})

test('a stage-up has more pictures (eleven): every capsule, the heart, three objects (hearts most often), every small one', () => {
  let withHearts = 0
  for (const seed of SEEDS) {
    const pieces = pickRecordFloaters(seed, true).map(({ piece }) => piece)
    assert.equal(pieces.length, 11)
    assert.ok(pieces.length > RECORD_FLOATER_SLOTS.length)
    assert.equal(LEVELUP_FLOATER_SLOTS.length, 11)
    assert.ok(pieces.includes(FLOATER_HEART))
    for (const capsule of FLOATER_CAPSULES) assert.ok(pieces.includes(capsule))
    assert.equal(pieces.filter(inGroup(FLOATER_LARGE_OBJECTS)).length, 3)
    for (const small of FLOATER_SMALL) assert.ok(pieces.includes(small))
    if (pieces.includes('hearts')) withHearts += 1
  }
  assert.ok(withHearts / SEEDS.length > 0.8, `hearts in ${withHearts} of ${SEEDS.length}`)
})

test('slots outside the strip sit above or below the card, never beside it', () => {
  for (const slot of [...RECORD_FLOATER_SLOTS, ...LEVELUP_FLOATER_SLOTS]) {
    if (slot.x < 0.1) {
      const outside = (slot.y <= 0 && (slot.dy ?? 0) < 0) || (slot.y >= 1 && (slot.dy ?? 0) > 0)
      assert.ok(outside, `${slot.id} at x ${slot.x} is over the card's side`)
    }
  }
})

test('the first slot a narrow screen shows always holds a capsule', () => {
  for (const levelUp of [false, true]) {
    for (const seed of SEEDS) {
      const firstNarrowLarge = pickRecordFloaters(seed, levelUp).find(({ slot }) => slot.kind === 'large' && slot.narrow)
      assert.ok(firstNarrowLarge && inGroup(FLOATER_CAPSULES)(firstNarrowLarge.piece), `${seed} ${levelUp}: ${firstNarrowLarge?.piece}`)
    }
  }
})

test('beside the card, every picture stays inside the strip at 1440 and 1280 (never over the card, never past the screen)', () => {
  // The strip right of the card (capsule-record-card.css `--record-strip`) and the picture scale at those widths.
  for (const [strip, scale] of [[122, 1], [94, 0.8]] as const) {
    for (const slot of [...RECORD_FLOATER_SLOTS, ...LEVELUP_FLOATER_SLOTS]) {
      const half = (slot.size * scale) / 2
      const centre = slot.x * strip
      assert.ok(centre + half <= strip, `${slot.id} passes the screen's edge at strip ${strip}`)
      if (slot.x >= 0.1) assert.ok(centre - half >= 0, `${slot.id} reaches over the card at strip ${strip}`)
    }
  }
})
