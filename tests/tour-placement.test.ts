import test from 'node:test'
import assert from 'node:assert/strict'
import { chooseGuidePlace, guideSize, overlap, type Box, type GuideInput, type GuidePlace, type GuideRoom, type Size } from '../src/features/tour/tour-placement.ts'
import { insideScreen } from '../src/features/tour/tour-spotlight.ts'

// Where the tour's mascot and bubble go (user decision 2026-11-30): tour-placement.ts.

const mascot = (height: number): Size => ({ width: Math.round((height * 400) / 504), height })
const SIZES = [320, 275, 237, 200, 180].map(mascot)
const PARTS: GuideInput = { bubble: { width: 360, height: 140 }, gap: 4, mascots: SIZES }
const NARROW: GuideInput = { bubble: { width: 256, height: 190 }, gap: 4, mascots: SIZES }
const room = (avoid: Box[] = [], width = 1440, height = 900): GuideRoom => ({ viewport: { width, height }, avoid, margin: 16, top: 72, gap: 20 })
const boxOf = (place: GuidePlace, input: GuideInput): Box => {
  const size = guideSize(place.layout, { bubble: input.bubble, gap: input.gap, mascot: place.size })
  return { left: place.left, top: place.top, right: place.left + size.width, bottom: place.top + size.height }
}
const inside = (box: Box, width: number, height: number) => box.left >= 0 && box.top >= 0 && box.right <= width && box.bottom <= height

test('the guide is the bubble and the mascot side by side, or the bubble over the mascot', () => {
  const parts = { bubble: { width: 360, height: 140 }, mascot: { width: 160, height: 200 }, gap: 4 }
  assert.deepEqual(guideSize('row', parts), { width: 524, height: 200 })
  assert.deepEqual(guideSize('stack', parts), { width: 360, height: 344 })
})

test('the mascot is large where there is room, and shrinks (to 180 at least) only where it is tight', () => {
  const card: Box = { left: 80, top: 306, right: 398, bottom: 774 }
  assert.equal(chooseGuidePlace(card, PARTS, room()).size.height, 320, 'home: the largest')
  // A lit area leaving a short band only (a 1280×800 window with a wide, tall area): smaller, never under 180.
  const tall: Box = { left: 40, top: 80, right: 1240, bottom: 520 }
  const place = chooseGuidePlace(tall, PARTS, room([], 1280, 800))
  assert.ok(place.size.height < 320 && place.size.height >= 180, JSON.stringify(place))
  assert.equal(overlap(boxOf(place, PARTS), tall), 0)
})

test('beside a card on the left (home): right of it, the mascot on the outer side, on screen, clear of the card', () => {
  const card: Box = { left: 80, top: 306, right: 398, bottom: 774 }
  const place = chooseGuidePlace(card, PARTS, room())
  const box = boxOf(place, PARTS)
  assert.equal(place.layout, 'row')
  assert.equal(place.mascot, 'right')
  assert.ok(box.left >= card.right, JSON.stringify(place))
  assert.equal(overlap(box, card), 0)
  assert.ok(inside(box, 1440, 900))
})

test('a lit area at the right goes to its left, the mascot on the left facing it', () => {
  const column: Box = { left: 925, top: 257, right: 1333, bottom: 785 }
  const place = chooseGuidePlace(column, PARTS, room())
  assert.equal(place.mascot, 'left')
  assert.ok(boxOf(place, PARTS).right <= column.left)
})

test('a wide lit area (the records board) leaves room only below it: the guide goes there', () => {
  const board: Box = { left: 66, top: 130, right: 1194, bottom: 560 }
  const place = chooseGuidePlace(board, PARTS, room([], 1280, 800))
  const box = boxOf(place, PARTS)
  assert.ok(box.top >= board.bottom, JSON.stringify(place))
  assert.ok(inside(box, 1280, 800))
})

test('the practice call: never over the dock, the chat, the face, the 「나」 tile or her line (1440 and 1280)', () => {
  for (const [width, height, stage, chat, self, line, dock, mode] of [
    [1440, 900, { left: 16, top: 64, right: 1050, bottom: 884 }, { left: 1064, top: 64, right: 1424, bottom: 884 }, { left: 821, top: 76, right: 1038, bottom: 232 }, { left: 153, top: 678, right: 913, bottom: 792 }, { left: 310, top: 804, right: 757, bottom: 868 }, { left: 1015, top: 16, right: 1208, bottom: 48 }],
    [1280, 800, { left: 16, top: 64, right: 930, bottom: 784 }, { left: 944, top: 64, right: 1264, bottom: 784 }, { left: 726, top: 76, right: 918, bottom: 213 }, { left: 93, top: 578, right: 853, bottom: 692 }, { left: 250, top: 704, right: 697, bottom: 768 }, { left: 855, top: 16, right: 1048, bottom: 48 }],
  ] as const) {
    const w = stage.right - stage.left, h = stage.bottom - stage.top
    const face: Box = { left: stage.left + w * 0.29, top: stage.top + h * 0.2, right: stage.left + w * 0.73, bottom: stage.top + h * 0.72 }
    const avoid = [dock, chat, face, self, line]
    for (const spot of [dock, mode]) {
      const place = chooseGuidePlace(spot, NARROW, room(avoid, width, height))
      const box = boxOf(place, NARROW)
      for (const part of [...avoid, spot]) assert.equal(overlap(box, part), 0, `${width}: ${JSON.stringify(place)} over ${JSON.stringify(part)}`)
      assert.ok(inside(box, width, height))
    }
  }
})

test('the lit area stays inside the screen sides so its ring shows (home hero path past the right edge)', () => {
  assert.deepEqual(insideScreen({ left: 577, top: 147, width: 900, height: 556 }, 1440), { left: 577, top: 147, width: 1434 - 577, height: 556 })
  assert.deepEqual(insideScreen({ left: -20, top: 0, width: 200, height: 50 }, 1440), { left: 6, top: 0, width: 174, height: 50 })
  const inside = { left: 100, top: 100, width: 300, height: 80 }
  assert.deepEqual(insideScreen(inside, 1440), inside)
})

test('a narrow window (390 px): the row would not fit, so the guide is the stack, wholly on screen (never a cut-off bubble)', () => {
  // The practice call at 390×844 with a title and a four-line body: bubble 256×230, the row needs 256 + 4 + 143 > 358.
  const input: GuideInput = { bubble: { width: 256, height: 230 }, gap: 4, mascots: SIZES }
  const dock: Box = { left: 30, top: 430, right: 360, bottom: 490 }
  const chat: Box = { left: 10, top: 500, right: 380, bottom: 840 }
  const face: Box = { left: 110, top: 150, right: 280, bottom: 330 }
  const spot: Box = { left: 240, top: 430, right: 300, bottom: 490 }
  const place = chooseGuidePlace(spot, input, room([dock, chat, face], 390, 844))
  assert.ok(inside(boxOf(place, input), 390, 844), JSON.stringify(place))
})
