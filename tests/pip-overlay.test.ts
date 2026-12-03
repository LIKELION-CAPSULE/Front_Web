import assert from 'node:assert/strict'
import test from 'node:test'
import {
  MATE_STILL_FACE, PIP_CHIN_AIR, PIP_FACE_CLEAR, PIP_FACE_GAP, pipFaceClear, pipFaceRect, pipOverlayFraming, pipOverlayPlace,
  pipOverlayRevealTop, pipOverlayUi, type PipRect,
} from '../src/features/mates/pip-overlay.ts'

const rect = (top: number, bottom: number, left: number, right: number): PipRect => ({ top, bottom, left, right })
const chinOf = (framing: { top: number; height: number }) => framing.top + framing.height * MATE_STILL_FACE.chin

test('the clear part of her face holds her eyes and mouth', () => {
  assert.ok(PIP_FACE_CLEAR.top < MATE_STILL_FACE.eyes && MATE_STILL_FACE.eyes < PIP_FACE_CLEAR.bottom)
  assert.ok(PIP_FACE_CLEAR.top < MATE_STILL_FACE.mouth && MATE_STILL_FACE.mouth < PIP_FACE_CLEAR.bottom)
})

// The default window (360 × 464 page): head 0 → 52, the bottom UI (her line's box with its name tag, the dock, the chat
// box) from 314, the 친밀도 card under the head on the left.
const head = 52
const ui = 314
const card = rect(50, 92, 10, 162)

test('her face between the head and her line, with air under her chin (the window decides, never her line)', () => {
  const place = pipOverlayPlace({ height: 464, free: rect(head, ui, 0, 360), blocks: [card], wide: false })
  assert.equal(place.fits, true)
  assert.equal(place.clearBottom, MATE_STILL_FACE.chin)
  const air = ui - chinOf(place.framing)
  // At least 20% of the band (262px) under her chin.
  assert.ok(air >= (ui - head) * PIP_CHIN_AIR.share - 0.5, `air ${air}`)
  assert.equal(pipFaceClear(place.framing, [rect(0, head, 0, 360), card, rect(ui, 464, 0, 360)]), true)
  // Her line opens up to 12px under her chin: ~60px (two more lines) over its usual size here.
  const openTop = pipOverlayRevealTop({ wide: false, faceBottom: chinOf(place.framing), headBottom: head, chin: true })
  assert.ok(ui + 18 - openTop >= 46, `room ${ui + 18 - openTop}`)
})

test('wide: her face stays left of the panel and under the head', () => {
  const { framing, fits } = pipOverlayPlace({ height: 340, free: rect(head, 340, 0, 336), wide: true })
  assert.equal(fits, true)
  const face = pipFaceRect(framing)
  assert.ok(face.right <= 336 && face.left >= 0 && face.top >= head)
})

test('a window too small for her face says so (the next step of UI goes)', () => {
  assert.equal(pipOverlayFraming({ height: 120, free: rect(36, 30, 0, 240) }).fits, false)
  assert.equal(pipOverlayPlace({ height: 120, free: rect(36, 30, 0, 240), wide: false }).fits, false)
  // Without the bottom UI (step 5) her face fits under the head.
  assert.equal(pipOverlayPlace({ height: 120, free: rect(36, 120, 0, 240), wide: false }).fits, true)
})

test('a framing that fits never puts UI over her eyes or mouth, at any size; her open line stays under her face', () => {
  for (const height of [200, 300, 380, 464, 560, 700]) {
    for (const bottomUi of [60, 90, 120, 160]) {
      const free = rect(44, height - bottomUi, 0, 300)
      const place = pipOverlayPlace({ height, free, wide: false })
      if (!place.fits) continue
      assert.equal(pipFaceClear(place.framing, [rect(0, 44, 0, 300), rect(height - bottomUi, height, 0, 300)]), true, `${height} / ${bottomUi}`)
      // Her line opened as high as it may (its name tag included) still leaves her eyes and mouth clear.
      const chin = place.clearBottom === MATE_STILL_FACE.chin
      const faceBottom = place.framing.top + place.framing.height * place.clearBottom
      const openTop = pipOverlayRevealTop({ wide: false, faceBottom, headBottom: 44, chin }) - 14
      assert.equal(pipFaceClear(place.framing, [rect(openTop, height, 0, 300)]), true, `open ${height} / ${bottomUi}`)
    }
  }
})

test('her opened line stays under her chin (or her mouth), or under the head in a wide window', () => {
  assert.equal(pipOverlayRevealTop({ wide: false, faceBottom: 200, headBottom: 52, chin: true }), 200 + PIP_CHIN_AIR.open + 14)
  assert.equal(pipOverlayRevealTop({ wide: false, faceBottom: 200, headBottom: 52, chin: false }), 200 + PIP_FACE_GAP + 14)
  assert.equal(pipOverlayRevealTop({ wide: true, faceBottom: 200, headBottom: 52, chin: true }), 52 + 8 + 14)
})

test('the steps a small window gives up', () => {
  assert.deepEqual(pipOverlayUi(0), { head: undefined, card: undefined, chatButton: false, lines: undefined, panel: undefined })
  assert.deepEqual(pipOverlayUi(3), { head: 'compact', card: 'hidden', chatButton: true, lines: undefined, panel: undefined })
  assert.deepEqual(pipOverlayUi(5), { head: 'compact', card: 'hidden', chatButton: true, lines: 1, panel: 'hidden' })
})
