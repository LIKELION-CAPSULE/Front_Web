import test from 'node:test'
import assert from 'node:assert/strict'
import {
  avoidBoxes, clampPoint, loadSelfTileRatio, nudgePoint, parseSelfTileRatio, pointFromRatio, pressEnded, ratioFromPoint, saveSelfTileRatio, selfTileAnnouncement, selfTilePlaceLabel, stepTile,
  SELF_TILE_DEFAULT, SELF_TILE_GAP, SELF_TILE_KEY, SELF_TILE_MARGIN, SELF_TILE_MIN_GAP, snapPoint, tileBounds,
  type Box, type Size,
} from '../src/features/mates/self-tile-position.ts'

const tile: Size = { w: 192, h: 137 }
const stage: Size = { w: 914, h: 720 }

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial))
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
  }
}

test('bounds keep the tile a margin inside the stage; a stage too small pins it to the margin', () => {
  const b = tileBounds(stage, tile)
  assert.deepEqual(b, { minX: 12, minY: 12, maxX: 914 - 192 - 12, maxY: 720 - 137 - 12 })
  const tiny = tileBounds({ w: 100, h: 80 }, tile)
  assert.equal(tiny.maxX, tiny.minX)
  assert.equal(tiny.maxY, tiny.minY)
})

test('clamp: a drop outside the stage ends on its edge, never outside', () => {
  const b = tileBounds(stage, tile)
  assert.deepEqual(clampPoint({ x: -500, y: -500 }, b), { x: 12, y: 12 })
  assert.deepEqual(clampPoint({ x: 5000, y: 5000 }, b), { x: b.maxX, y: b.maxY })
  assert.deepEqual(clampPoint({ x: 300, y: 200 }, b), { x: 300, y: 200 })
})

test('the default corner (top right) is ratio 1, 0 = the stylesheet\'s 12px margins', () => {
  const b = tileBounds(stage, tile)
  assert.deepEqual(pointFromRatio(SELF_TILE_DEFAULT, b), { x: stage.w - tile.w - SELF_TILE_MARGIN, y: SELF_TILE_MARGIN })
})

test('ratio round trip, and the same relative place after the stage changes size (window, chat panel, full screen)', () => {
  const big = tileBounds(stage, tile)
  const ratio = ratioFromPoint({ x: 300, y: 400 }, big)
  const back = pointFromRatio(ratio, big)
  assert.ok(Math.abs(back.x - 300) < 1e-9 && Math.abs(back.y - 400) < 1e-9)
  const small = tileBounds({ w: 626, h: 532 }, { w: 128, h: 98 })
  const moved = pointFromRatio(ratio, small)
  assert.ok(moved.x >= small.minX && moved.x <= small.maxX && moved.y >= small.minY && moved.y <= small.maxY, 'inside the smaller stage')
  const again = ratioFromPoint(moved, small)
  assert.ok(Math.abs(again.fx - ratio.fx) < 1e-9 && Math.abs(again.fy - ratio.fy) < 1e-9, 'the same ratio: it stays where it was relative to the stage')
  // Corners stay corners.
  for (const [fx, fy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const p = pointFromRatio({ fx, fy }, small)
    assert.ok(p.x === small.minX || p.x === small.maxX)
    assert.ok(p.y === small.minY || p.y === small.maxY)
  }
})

test('a stage with no room on an axis reads as the default corner\'s value', () => {
  const pinned = tileBounds({ w: 100, h: 80 }, tile)
  assert.deepEqual(ratioFromPoint({ x: 12, y: 12 }, pinned), SELF_TILE_DEFAULT)
  assert.deepEqual(pointFromRatio({ fx: 0.4, fy: 0.9 }, pinned), { x: 12, y: 12 })
})

test('snap: near a margin it sticks to it, per axis, so a drop near a corner takes the corner; far from them it stays', () => {
  const b = tileBounds(stage, tile)
  assert.deepEqual(snapPoint({ x: 20, y: 30 }, b), { x: 12, y: 12 })
  assert.deepEqual(snapPoint({ x: b.maxX - 10, y: b.maxY - 20 }, b), { x: b.maxX, y: b.maxY })
  assert.deepEqual(snapPoint({ x: 300, y: 20 }, b), { x: 300, y: 12 }, 'only the near axis sticks')
  assert.deepEqual(snapPoint({ x: 300, y: 250 }, b), { x: 300, y: 250 })
  assert.deepEqual(snapPoint({ x: 12 + 25, y: 250 }, b), { x: 37, y: 250 }, 'just past the threshold: free')
})

const talk: Box = { x: 12, y: 12, w: 226, h: 34 }
const dock: Box = { x: 208, y: 640, w: 498, h: 64 }

test('avoid: the tile never rests over the 「말 걸기」 control or the dock', () => {
  const b = tileBounds(stage, tile)
  const clear = (p: { x: number; y: number }, boxes: Box[], gap: number) =>
    boxes.every((box) => !(p.x < box.x + box.w + gap && p.x + tile.w + gap > box.x && p.y < box.y + box.h + gap && p.y + tile.h + gap > box.y))
  // Top-left corner: under the control.
  const topLeft = avoidBoxes({ x: 12, y: 12 }, tile, [talk, dock], b)
  assert.deepEqual(topLeft, { x: 12, y: talk.y + talk.h + SELF_TILE_GAP })
  // Bottom centre: above the dock.
  const bottomCenter = avoidBoxes({ x: 394, y: b.maxY }, tile, [talk, dock], b)
  assert.equal(bottomCenter.y, dock.y - SELF_TILE_GAP - tile.h)
  assert.equal(bottomCenter.x, 394)
  // Everywhere on a grid of drops: inside the stage and clear of both boxes (at the full gap or the thin one).
  for (let x = 0; x <= 900; x += 60) {
    for (let y = 0; y <= 720; y += 40) {
      const p = avoidBoxes({ x, y }, tile, [talk, dock], b)
      assert.ok(p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY, `inside at ${x},${y}`)
      assert.ok(clear(p, [talk, dock], SELF_TILE_MIN_GAP), `clear at ${x},${y} -> ${p.x},${p.y}`)
    }
  }
  // Open stage: untouched.
  assert.deepEqual(avoidBoxes({ x: 400, y: 250 }, tile, [talk, dock], b), { x: 400, y: 250 })
})

test('avoid: a corner beside the dock that only breaks the clear space by a few px slides to a thin gap, not over the dock', () => {
  const b = tileBounds(stage, tile)
  // Bottom-left corner: its right edge (204) is 4px from the dock (208): inside the 10px gap.
  const corner = avoidBoxes({ x: b.minX, y: b.maxY }, tile, [talk, dock], b)
  assert.equal(corner.y, b.maxY, 'stays at the bottom')
  assert.ok(corner.x + tile.w <= dock.x - SELF_TILE_MIN_GAP + 1e-9, 'left of the dock')
})

test('avoid: with no way out (a very small stage) the clamped place stays', () => {
  const small = tileBounds({ w: 260, h: 200 }, tile)
  const box: Box = { x: 0, y: 0, w: 260, h: 200 }
  const p = avoidBoxes({ x: 50, y: 50 }, tile, [box], small)
  assert.ok(p.x >= small.minX && p.x <= small.maxX && p.y >= small.minY && p.y <= small.maxY)
})

test('keyboard step: moves by the step and stops at the stage edge', () => {
  const b = tileBounds(stage, tile)
  assert.deepEqual(nudgePoint({ x: 300, y: 300 }, 16, 0, b), { x: 316, y: 300 })
  assert.deepEqual(nudgePoint({ x: 300, y: 300 }, 0, -64, b), { x: 300, y: 236 })
  assert.deepEqual(nudgePoint({ x: 14, y: 14 }, -64, -64, b), { x: 12, y: 12 })
})

test('saved values: two finite numbers held to 0…1; anything else is "never moved"', () => {
  assert.deepEqual(parseSelfTileRatio({ fx: 0.25, fy: 0.75 }), { fx: 0.25, fy: 0.75 })
  assert.deepEqual(parseSelfTileRatio({ fx: -3, fy: 9 }), { fx: 0, fy: 1 })
  for (const junk of [null, undefined, 5, 'x', [], {}, { fx: 1 }, { fx: '1', fy: 0 }, { fx: Number.NaN, fy: 0 }, { fx: Infinity, fy: 0 }]) {
    assert.equal(parseSelfTileRatio(junk), null)
  }
})

test('remembered in this browser: saved as ratios, read back; blocked, full or junk storage reads as never moved', () => {
  const storage = memoryStorage()
  assert.equal(loadSelfTileRatio(storage), null)
  saveSelfTileRatio({ fx: 0.123456, fy: 0.9 }, storage)
  assert.deepEqual(JSON.parse(storage.values.get(SELF_TILE_KEY)!), { fx: 0.1235, fy: 0.9 })
  assert.deepEqual(loadSelfTileRatio(storage), { fx: 0.1235, fy: 0.9 })
  saveSelfTileRatio(null, storage)
  assert.equal(storage.values.has(SELF_TILE_KEY), false)
  assert.equal(loadSelfTileRatio(memoryStorage({ [SELF_TILE_KEY]: '{oops' })), null)
  assert.equal(loadSelfTileRatio(memoryStorage({ [SELF_TILE_KEY]: '[1,2]' })), null)
  const blocked = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('full') }, removeItem: () => { throw new Error('blocked') } }
  assert.equal(loadSelfTileRatio(blocked), null)
  assert.doesNotThrow(() => saveSelfTileRatio({ fx: 1, fy: 0 }, blocked))
  assert.doesNotThrow(() => saveSelfTileRatio(null, blocked))
  assert.equal(loadSelfTileRatio(null), null)
})

test('press ended: a mouse / pen move with no button down is a stale drag; touch is never judged this way', () => {
  assert.equal(pressEnded({ pointerType: 'mouse', buttons: 0 }), true)
  assert.equal(pressEnded({ pointerType: 'pen', buttons: 0 }), true)
  assert.equal(pressEnded({ pointerType: 'mouse', buttons: 1 }), false)
  assert.equal(pressEnded({ pointerType: 'touch', buttons: 0 }), false)
})

test('keyboard step over a box: a card in the way is stepped over to its far side, not bounced back', () => {
  const b = tileBounds(stage, tile)
  const card: Box = { x: 300, y: 12, w: 300, h: 80 }
  // Moving right into the card from its left: ends right of the card with the full gap.
  const right = stepTile({ x: 100, y: 12 }, 16, 0, tile, [card], b)
  assert.equal(right.outcome, 'jumped')
  assert.equal(right.point.x, card.x + card.w + SELF_TILE_GAP)
  // The old resting rule alone sent it back to where it came from.
  const bounced = avoidBoxes(nudgePoint({ x: 100, y: 12 }, 16, 0, b), tile, [card], b)
  assert.ok(bounced.x + tile.w <= card.x || bounced.y >= card.y + card.h, 'the resting rule pushed it back / below, not over the card to the right')
  // Moving down from above the card? the tile jumps below it (full gap), staying inside the bounds.
  const down = stepTile({ x: 100, y: 50 }, 0, 16, tile, [{ x: 60, y: 200, w: 300, h: 80 }], b)
  assert.equal(down.outcome, 'jumped')
  assert.equal(down.point.y, 200 + 80 + SELF_TILE_GAP)
  // The other way (left / up) lands before the box.
  const left = stepTile({ x: 570, y: 300 }, -16, 0, tile, [{ x: 400, y: 280, w: 160, h: 200 }], b)
  assert.equal(left.outcome, 'jumped')
  assert.equal(left.point.x, 400 - SELF_TILE_GAP - tile.w)
})

test('keyboard step: blocked when there is no room beyond the box, edge at the stage edge, plain otherwise', () => {
  const b = tileBounds(stage, tile)
  // A box reaching the right stage edge: nowhere to land on its far side.
  const wall: Box = { x: 400, y: 0, w: stage.w - 400, h: stage.h }
  const stuck = stepTile({ x: 200, y: 300 }, 16, 0, tile, [wall], b)
  assert.deepEqual(stuck, { point: { x: 200, y: 300 }, outcome: 'blocked' })
  assert.equal(stepTile({ x: b.maxX, y: 300 }, 16, 0, tile, [], b).outcome, 'edge')
  assert.deepEqual(stepTile({ x: 300, y: 300 }, 16, 0, tile, [], b), { point: { x: 316, y: 300 }, outcome: 'moved' })
  // Resting beside a box (thin gap): sliding along it is a normal step, not a jump over it.
  const dock: Box = { x: 400, y: 300, w: 100, h: 200 }
  const slide = stepTile({ x: 400 - tile.w - SELF_TILE_MIN_GAP, y: 100 }, 0, 16, tile, [dock], b)
  assert.equal(slide.outcome, 'moved')
})

test('keyboard step: two boxes in a row are both stepped over', () => {
  const b = tileBounds(stage, tile)
  const one: Box = { x: 220, y: 100, w: 100, h: 200 }
  const two: Box = { x: 330, y: 100, w: 100, h: 200 }
  const r = stepTile({ x: 12, y: 150 }, 64, 0, tile, [one, two], b)
  assert.equal(r.outcome, 'jumped')
  assert.ok(r.point.x >= two.x + two.w + SELF_TILE_GAP)
})

test('announcements: where the tile is, and why it did not move', () => {
  const b = tileBounds(stage, tile)
  assert.equal(selfTilePlaceLabel({ x: b.maxX, y: b.minY }, b), '오른쪽 위, 오른쪽·위 가장자리')
  assert.equal(selfTilePlaceLabel({ x: b.minX, y: b.maxY }, b), '왼쪽 아래, 왼쪽·아래 가장자리')
  assert.equal(selfTilePlaceLabel({ x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }, b), '가운데')
  assert.equal(selfTilePlaceLabel({ x: (b.minX + b.maxX) / 2, y: b.minY }, b), '위, 위 가장자리')
  assert.match(selfTileAnnouncement('jumped', '오른쪽 위'), /건너/)
  assert.match(selfTileAnnouncement('edge', '오른쪽 위'), /더 갈 수 없어요/)
  assert.match(selfTileAnnouncement('blocked', '가운데'), /막혀/)
  assert.match(selfTileAnnouncement('home', '오른쪽 위'), /기본 위치/)
})

// ---- the tile's size (2026-12-01) ----
import {
  anchoredMaxScale, clampScale, dragScale, loadSelfTileScale, parseSelfTileScale, resizedOrigin, saveSelfTileScale, scaleLimits, selfTileScaleAnnouncement,
  stepScale, SELF_TILE_MAX_SHARE, SELF_TILE_MAX_WIDTH, SELF_TILE_MIN_WIDTH, SELF_TILE_SCALE_KEY,
} from '../src/features/mates/self-tile-position.ts'

const base: Size = { w: 160, h: 120 }

test('scale limits: the default is always inside; the minimum is the least width; the maximum is the stage share', () => {
  const l = scaleLimits(base, { w: 626, h: 732 })
  assert.equal(l.min, SELF_TILE_MIN_WIDTH / 160)
  assert.equal(l.max, ((626 - 24) * SELF_TILE_MAX_SHARE) / 160)
  assert.ok(l.min < 1 && 1 < l.max)
  // A wide stage is held by the absolute width.
  assert.equal(scaleLimits({ w: 220, h: 160 }, { w: 1700, h: 900 }).max, SELF_TILE_MAX_WIDTH / 220)
  // A stage too small to give more keeps the default; a base already narrower than the minimum cannot shrink.
  assert.equal(scaleLimits(base, { w: 200, h: 200 }).max, 1)
  assert.equal(scaleLimits({ w: 100, h: 80 }, { w: 626, h: 732 }).min, 1)
})

test('clampScale holds the scale inside the limits', () => {
  const l = { min: 0.7, max: 2 }
  assert.equal(clampScale(0.1, l), 0.7)
  assert.equal(clampScale(5, l), 2)
  assert.equal(clampScale(1.3, l), 1.3)
})

test('a corner drag keeps the proportions: the width and the height each ask for a scale and they are averaged', () => {
  assert.equal(dragScale({ edge: 'right', dx: 0, dy: 0, start: base, base }), 1)
  assert.equal(dragScale({ edge: 'right', dx: 80, dy: 60, start: base, base }), 1.5)
  // The left corner grows to the left: dx negative is bigger.
  assert.equal(dragScale({ edge: 'left', dx: -80, dy: 60, start: base, base }), 1.5)
  assert.equal(dragScale({ edge: 'left', dx: 80, dy: -60, start: base, base }), 0.5)
  // A drag along one axis only is half-way (the tile does not stretch).
  assert.equal(dragScale({ edge: 'right', dx: 160, dy: 0, start: base, base }), 1.5)
})

test('the corner opposite the handle stays: the most it grows is the room on the handle side and below', () => {
  const stage: Size = { w: 626, h: 732 }
  // Dragging the right corner of a tile at x=400: room to the right is 626-12-400.
  assert.equal(anchoredMaxScale({ edge: 'right', origin: { x: 400, y: 12 }, start: base, base, stage }), (626 - 12 - 400) / 160)
  // Dragging the left corner: the right edge (x + w = 560) stays; room is 560-12.
  assert.equal(anchoredMaxScale({ edge: 'left', origin: { x: 400, y: 12 }, start: base, base, stage }), (400 + 160 - 12) / 160)
  // Near the bottom, the height is what limits.
  assert.equal(anchoredMaxScale({ edge: 'right', origin: { x: 12, y: 700 }, start: base, base, stage }), (732 - 12 - 700) / 120)
})

test('resizedOrigin: the right corner keeps the top-left; the left corner keeps the right edge', () => {
  const next: Size = { w: 240, h: 180 }
  assert.deepEqual(resizedOrigin({ x: 100, y: 20 }, base, next, 'right'), { x: 100, y: 20 })
  assert.deepEqual(resizedOrigin({ x: 100, y: 20 }, base, next, 'left'), { x: 20, y: 20 })
})

test('+/- steps (Shift: big) end at the limits, and say so', () => {
  const l = { min: 0.7, max: 1.5 }
  assert.equal(stepScale(1, 1, false, l), 1.1)
  assert.equal(stepScale(1, -1, true, l), 0.75)
  assert.equal(stepScale(1.45, 1, true, l), 1.5)
  assert.equal(stepScale(0.72, -1, false, l), 0.7)
  assert.equal(stepScale(1.1 + 0.1, 1, false, l), 1.3) // no 1.3000000000000003
  assert.equal(selfTileScaleAnnouncement('resized', 1.1), '나 화면 크기: 110%')
  assert.match(selfTileScaleAnnouncement('largest', 1.5), /더 키울 수 없어요/)
  assert.match(selfTileScaleAnnouncement('smallest', 0.7), /더 줄일 수 없어요/)
  assert.match(selfTileScaleAnnouncement('default', 1), /기본 크기/)
})

test('the remembered size: junk reads as the default; 1 and null forget it; blocked storage is harmless', () => {
  assert.equal(parseSelfTileScale(1.4), 1.4)
  for (const junk of [0, -1, NaN, Infinity, '1.4', null, undefined, {}, 11]) assert.equal(parseSelfTileScale(junk), null)
  const storage = memoryStorage()
  saveSelfTileScale(1.40004, storage)
  assert.equal(storage.values.get(SELF_TILE_SCALE_KEY), '1.4')
  assert.equal(loadSelfTileScale(storage), 1.4)
  saveSelfTileScale(1, storage)
  assert.equal(storage.values.has(SELF_TILE_SCALE_KEY), false)
  assert.equal(loadSelfTileScale(memoryStorage({ [SELF_TILE_SCALE_KEY]: 'not json' })), null)
  assert.doesNotThrow(() => saveSelfTileScale(1.5, { setItem() { throw new Error('full') }, removeItem() { throw new Error('full') } }))
  assert.equal(loadSelfTileScale(null), null)
})
