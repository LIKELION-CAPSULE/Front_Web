import test from 'node:test'
import assert from 'node:assert/strict'
import {
  avoidBoxes, clampPoint, loadSelfTileRatio, nudgePoint, parseSelfTileRatio, pointFromRatio, ratioFromPoint, saveSelfTileRatio,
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
