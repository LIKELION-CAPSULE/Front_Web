import assert from 'node:assert/strict'
import test from 'node:test'
import {
  MATE_STILL_FACE, PIP_FACE_CLEAR, PIP_FACE_GAP, PIP_REVEAL_RESERVE, pipFaceClear, pipFaceRect, pipLayoutChoice, pipOverlayFraming,
  pipOverlayPlace, pipOverlayRevealTop, type PipRect,
} from '../src/features/mates/pip-overlay.ts'

const rect = (top: number, bottom: number, left: number, right: number): PipRect => ({ top, bottom, left, right })

test('the clear part of her face holds her eyes and mouth', () => {
  assert.ok(PIP_FACE_CLEAR.top < MATE_STILL_FACE.eyes && MATE_STILL_FACE.eyes < PIP_FACE_CLEAR.bottom)
  assert.ok(PIP_FACE_CLEAR.top < MATE_STILL_FACE.mouth && MATE_STILL_FACE.mouth < PIP_FACE_CLEAR.bottom)
})

// The default window (360 × 464 page): head 0 → 52, the bottom UI from 314 (her line, the dock, the chat box).
const head = 52
const ui = 314

test('stacked: her face lies between the head and the bottom UI, with room for her line to open', () => {
  const { framing, fits, reserve } = pipOverlayPlace({ height: 464, free: rect(head, ui, 0, 360), wide: false })
  assert.equal(fits, true)
  assert.equal(reserve, PIP_REVEAL_RESERVE)
  const face = pipFaceRect(framing)
  assert.ok(face.top >= head + PIP_FACE_GAP - 0.5)
  assert.ok(face.bottom <= ui - PIP_REVEAL_RESERVE - PIP_FACE_GAP + 0.5)
  assert.equal(pipFaceClear(framing, [rect(0, head, 0, 360), rect(ui, 464, 0, 360)]), true)
  // Her box reaches halfway down the bottom UI (its faded edge behind her line's box).
  assert.ok(framing.top + framing.height >= ui + (464 - ui) / 2 - 0.5)
})

test('a card over her face pushes the band under it', () => {
  const card = rect(50, 92, 10, 162)
  const { framing, fits } = pipOverlayPlace({ height: 464, free: rect(head, ui, 0, 360), blocks: [card], wide: false })
  assert.equal(fits, true)
  assert.equal(pipFaceClear(framing, [card]), true)
})

test('wide: her face stays left of the panel and under the head', () => {
  const { framing, fits } = pipOverlayPlace({ height: 340, free: rect(head, 340, 0, 336), wide: true })
  assert.equal(fits, true)
  const face = pipFaceRect(framing)
  assert.ok(face.right <= 336 && face.left >= 0 && face.top >= head)
  assert.equal(pipFaceClear(framing, [rect(0, 340, 336, 560), rect(0, head, 0, 560)]), true)
})

test('a window too small for her face says so (the next step of UI goes)', () => {
  // 240 × 120 with a 36px head and a 90px bottom UI: no room between them.
  assert.equal(pipOverlayFraming({ height: 120, free: rect(36, 30, 0, 240) }).fits, false)
  assert.equal(pipOverlayPlace({ height: 120, free: rect(36, 30, 0, 240), wide: false }).fits, false)
  // Without the bottom UI (step 5) her face fits under the head.
  assert.equal(pipOverlayPlace({ height: 120, free: rect(36, 120, 0, 240), wide: false }).fits, true)
})

test('a framing that fits never puts UI over her eyes or mouth, at any size', () => {
  for (const height of [200, 300, 380, 464, 560, 700]) {
    for (const bottomUi of [60, 90, 120, 160]) {
      const free = rect(44, height - bottomUi, 0, 300)
      const { framing, fits } = pipOverlayPlace({ height, free, wide: false })
      if (!fits) continue
      assert.equal(pipFaceClear(framing, [rect(0, 44, 0, 300), rect(height - bottomUi, height, 0, 300)]), true, `${height} / ${bottomUi}`)
    }
  }
})

test('her opened line stays under her face (stacked) or under the head (wide)', () => {
  assert.equal(pipOverlayRevealTop({ wide: false, faceBottom: 200, headBottom: 52 }), 200 + PIP_FACE_GAP + 14)
  assert.equal(pipOverlayRevealTop({ wide: true, faceBottom: 200, headBottom: 52 }), 52 + 8 + 14)
})

test('the overlay is a development choice only', () => {
  assert.equal(pipLayoutChoice({ dev: false, search: '?pipLayout=overlay', stored: 'overlay' }), 'split')
  assert.equal(pipLayoutChoice({ dev: true, search: '', stored: null }), 'split')
  assert.equal(pipLayoutChoice({ dev: true, search: '?pipLayout=overlay', stored: null }), 'overlay')
  assert.equal(pipLayoutChoice({ dev: true, search: '', stored: 'overlay' }), 'overlay')
  assert.equal(pipLayoutChoice({ dev: true, search: '?pipLayout=split', stored: 'overlay' }), 'split')
})
