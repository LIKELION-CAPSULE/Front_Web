import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DOZE_STILL_POSE,
  DOZE_TIMINGS_MS,
  WAKE_EXPRESSION_CUES,
  dozePose,
  fallAsleepPose,
  dozeHint,
  parseDozeDevQuery,
  PASSWORD_SHUT,
  passwordShutPose,
  passwordTurn,
  stepPasswordShut,
  TAP_BURST,
  TAP_BURST_RESET,
  countTap,
  stepTapBurstMouth,
  tapBurstMouthPose,
  type TapBurstCounter,
  wakeGreetDelay,
  wakePose,
} from '../src/features/auth/login-variants/doze/doze-motion.ts'
import {
  DOZE_COMPACT_FRAMING,
  DOZE_FRAMING,
  DOZE_STILL_RENDER,
  computeDozeCamera,
  computeDozeScene,
  computeStillBox,
  dozeBubbleAnchor,
  isPointerNearFace,
} from '../src/features/auth/login-variants/doze/doze-view.ts'
import { CHAERIN_V2_LANDMARKS, modelPointToScreen } from '../src/features/mate-render/aliving-view.ts'

const close = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`)

test('the nod cycle starts on the doze still pose, so the live model fades in without a jump', () => {
  const { params, lean } = dozePose(0)
  for (const [key, value] of Object.entries(DOZE_STILL_POSE)) close(params[key as keyof typeof params] ?? NaN, value)
  close(lean, 1)
  // One full period later it is back there.
  close(dozePose(DOZE_TIMINGS_MS.nodPeriod).params.ParamAngleY ?? NaN, DOZE_STILL_POSE.ParamAngleY)
})

test('dozing keeps the eyes (almost) shut and the head within the nod range', () => {
  for (let t = 0; t < DOZE_TIMINGS_MS.nodPeriod; t += 50) {
    const { params, lean } = dozePose(t)
    assert.ok((params.ParamEyeLOpen ?? 1) <= 0.2, `eyes at ${t}`)
    assert.ok((params.ParamAngleY ?? 0) >= -30 && (params.ParamAngleY ?? 0) <= -5, `head at ${t}`)
    assert.ok(lean >= 0 && lean <= 1)
  }
})

test('waking: starts from the pose she was in, yawns with the expression, hands the face back at the greeting', () => {
  const from = dozePose(1234).params
  const first = wakePose(0, from)
  assert.ok(first)
  close(first.ParamAngleY ?? NaN, from.ParamAngleY ?? NaN)
  // During the yawn the eyes are left to the `yawn` expression.
  const yawn = wakePose((DOZE_TIMINGS_MS.wakeYawnAt + DOZE_TIMINGS_MS.wakeYawnEnd) / 2, from)
  assert.ok(yawn)
  assert.equal(yawn.ParamEyeLOpen, undefined)
  // Just before the greeting: eyes open, head level.
  const end = wakePose(DOZE_TIMINGS_MS.wakeGreetAt - 1, from)
  assert.ok(end && (end.ParamEyeLOpen ?? 0) > 0.95)
  assert.equal(wakePose(DOZE_TIMINGS_MS.wakeGreetAt, from), null)
  assert.deepEqual(
    WAKE_EXPRESSION_CUES.map((cue) => cue.expression),
    ['yawn', null, 'happy'],
  )
  // 1.5–2.5 s from the trigger to the greeting (live), shorter on the still path, quickest without motion.
  const live = wakeGreetDelay('live', false)
  assert.ok(live >= 1500 && live <= 2500)
  assert.ok(wakeGreetDelay('static', false) <= live)
  assert.ok(wakeGreetDelay('live', true) < 500)
})

test('falling asleep ends on the start of the nod cycle', () => {
  const end = fallAsleepPose(DOZE_TIMINGS_MS.fallAsleep)
  const start = dozePose(0).params
  for (const key of ['ParamAngleY', 'ParamAngleZ', 'ParamEyeLOpen'] as const) close(end[key] ?? NaN, start[key] ?? NaN, 1e-3)
  const begin = fallAsleepPose(0)
  close(begin.ParamEyeLOpen ?? NaN, 1)
  close(begin.ParamAngleY ?? NaN, 0)
})

test('DEV query: static=1 forces the still path, doze=awake starts awake', () => {
  assert.deepEqual(parseDozeDevQuery('?static=1'), { forceStatic: true, forceAwake: false })
  assert.deepEqual(parseDozeDevQuery('?doze=awake&static=1'), { forceStatic: true, forceAwake: true })
  assert.deepEqual(parseDozeDevQuery('?mode=login'), { forceStatic: false, forceAwake: false })
})

test('camera: head below the top margin, desk edge leaves the dialogue dock\'s room at the bottom', () => {
  for (const [cw, ch] of [
    [893, 900],
    [794, 720],
    [1280, 420],
  ] as const) {
    const { view, k } = computeDozeCamera(cw, ch)
    const head = modelPointToScreen(CHAERIN_V2_LANDMARKS.centerX, CHAERIN_V2_LANDMARKS.headTopY, cw, ch, view)
    const desk = modelPointToScreen(CHAERIN_V2_LANDMARKS.centerX, DOZE_FRAMING.deskTopModelY, cw, ch, view)
    close(head.k, k)
    close(head.x, cw / 2)
    assert.ok(head.y >= ch * DOZE_FRAMING.headMarginRatio - 1e-6, `head top at ${cw}×${ch}`)
    const front = ch - desk.y
    assert.ok(front >= DOZE_FRAMING.deskFrontMin - 1e-6 && front <= DOZE_FRAMING.deskFrontMax + 1e-6, `desk front ${front}`)
  }
})

test('stills line up with the live model: the hero render box maps model px exactly like the engine', () => {
  const cw = 893
  const ch = 900
  const { view } = computeDozeCamera(cw, ch)
  const box = computeStillBox(DOZE_STILL_RENDER, cw, ch, view)
  const kRender = (Math.min(DOZE_STILL_RENDER.size.width, DOZE_STILL_RENDER.size.height) / 1280) * DOZE_STILL_RENDER.view.zoom
  // The render's center is model (view.cx, view.cy).
  const center = modelPointToScreen(DOZE_STILL_RENDER.view.cx, DOZE_STILL_RENDER.view.cy, cw, ch, view)
  close(box.left + box.width / 2, center.x, 1e-6)
  close(box.top + box.height / 2, center.y, 1e-6)
  close(box.width, (DOZE_STILL_RENDER.size.width / kRender) * center.k, 1e-6)
})

test('scene: laptop lid between chest and desk, tap target over head and chest, proximity radius', () => {
  const scene = computeDozeScene(893, 900)
  assert.ok(scene.lid.top > scene.face.y)
  close(scene.lid.top + scene.lid.height, scene.deskTop)
  close(scene.lid.left + scene.lid.width / 2, 893 / 2)
  assert.ok(scene.hit.top < scene.face.y && scene.hit.top + scene.hit.height > scene.face.y)
  assert.ok(isPointerNearFace({ x: scene.face.x + 100, y: scene.face.y }, scene.face, 120))
  assert.ok(!isPointerNearFace({ x: scene.face.x + 300, y: scene.face.y }, scene.face, 120))
})

test('the dozing bubble names her with the right particle; z z Z beside her head, the head top above her face', () => {
  assert.deepEqual(dozeHint('채린', false), { title: '채린이 졸고 있어요', action: '눌러서 깨워 보세요' })
  assert.deepEqual(dozeHint('도하', true), { title: '도하가 졸고 있어요', action: 'Enter 키로 깨워 보세요' })
  const scene = computeDozeScene(893, 900)
  assert.ok(scene.zz.x > scene.face.x, 'z z Z on the side of her head')
  assert.ok(scene.head.y < scene.face.y - 100 * scene.k, 'head top well above the eyes')
  close(scene.head.x, scene.face.x)
})

test('half screen (compact): the desk front shrinks to a sliver, so she is drawn larger, centred', () => {
  const [cw, ch] = [900, 540]
  const wide = computeDozeCamera(cw, ch)
  const compact = computeDozeCamera(cw, ch, true)
  assert.ok(compact.k > wide.k * 1.15, `compact k ${compact.k} vs ${wide.k}`)
  const desk = modelPointToScreen(CHAERIN_V2_LANDMARKS.centerX, DOZE_FRAMING.deskTopModelY, cw, ch, compact.view)
  const front = ch - desk.y
  assert.ok(front >= DOZE_COMPACT_FRAMING.deskFrontMin - 1e-6 && front <= DOZE_COMPACT_FRAMING.deskFrontMax + 1e-6, `front ${front}`)
  const scene = computeDozeScene(cw, ch, compact)
  close(scene.mate.cx, scene.still.left + scene.still.width / 2)
  close(scene.mate.cx, cw / 2, 1e-6)
})

test('lid icon keystone: on screen its sides run parallel to the lid sides; bottom edge and centre stay put', async () => {
  const { iconKeystone } = await import('../src/features/auth/login-variants/doze/doze-view.ts')
  // A lid like the 1440 one: flat width W, the icon w × h with its bottom hb above the lid's bottom edge.
  const W = 406, w = 50, h = 48.3, hb = 75, tilt = (20 * Math.PI) / 180, P = 870
  const { m, g } = iconKeystone({ lidWidth: W, iconWidth: w, iconHeight: h, iconBottomFromLidBottom: hb, tilt, perspective: P })
  assert.ok(m > 1, 'the top of the icon is wider than its bottom')
  // Lid projection (perspective P around the lid's bottom centre, rotateX(-tilt)): height t above the bottom edge →
  // screen x scaled by S, screen y = t·cos·S.
  const lidProject = (x: number, t: number) => {
    const S = P / (P - t * Math.sin(tilt))
    return { x: x * S, y: -t * Math.cos(tilt) * S }
  }
  // Keystone in the icon's own plane, origin at its bottom centre, y up negative: x' = x/(1+g·y), y' = (y/m)/(1+g·y).
  const key = (x: number, y: number) => ({ x: x / (1 + g * y), y: y / m / (1 + g * y) })
  const iconCorner = (x: number, y: number) => {
    const k = key(x, y)
    return lidProject(k.x, hb - k.y)
  }
  const angle = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.atan2(b.x - a.x, a.y - b.y)
  const lidRight = angle(lidProject(W / 2, 0), lidProject(W / 2, 200))
  const iconRight = angle(iconCorner(w / 2, 0), iconCorner(w / 2, -h))
  const iconLeft = angle(iconCorner(-w / 2, 0), iconCorner(-w / 2, -h))
  assert.ok(Math.abs(iconRight - lidRight) < 1e-9, `right ${iconRight} vs lid ${lidRight}`)
  assert.ok(Math.abs(iconLeft + lidRight) < 1e-9, 'left mirrors right')
  // Bottom corners, height and centre unchanged by the keystone.
  assert.deepEqual(key(w / 2, 0), { x: w / 2, y: 0 })
  assert.ok(Math.abs(key(0, -h).y + h) < 1e-9 && key(0, -h).x === 0)
})

test('password focus: the eyes shut within closeMs and open again within openMs, reversing from wherever they are', () => {
  let shut = 0
  for (let t = 0; t < PASSWORD_SHUT.closeMs; t += 16) shut = stepPasswordShut(shut, 1, 16)
  close(stepPasswordShut(shut, 1, 16), 1)
  assert.equal(stepPasswordShut(1, 1, 1000), 1, 'never past shut')
  // Leaving halfway: it opens from the middle, no jump.
  const half = stepPasswordShut(0, 1, PASSWORD_SHUT.closeMs / 2)
  close(half, 0.5)
  assert.ok(stepPasswordShut(half, 0, 16) < half)
  close(stepPasswordShut(1, 0, PASSWORD_SHUT.openMs), 0)
  assert.equal(stepPasswordShut(0.3, 0, 10_000), 0, 'never past open')
  assert.equal(stepPasswordShut(0.4, 1, -50), 0.4, 'a negative frame step does nothing')
})

test('password focus pose: fully open and level at 0 (a seamless hand-back), shut and tilted at 1', () => {
  assert.deepEqual(passwordShutPose(0), { ParamEyeLOpen: 1, ParamEyeROpen: 1, ParamAngleZ: 0 })
  const shut = passwordShutPose(1)
  close(shut.ParamEyeLOpen ?? NaN, 0)
  close(shut.ParamEyeROpen ?? NaN, 0)
  close(shut.ParamAngleZ ?? NaN, PASSWORD_SHUT.tiltDeg)
  // Only the eyelids and the roll: the head's turn stays with the player.
  assert.deepEqual(Object.keys(shut).sort(), ['ParamAngleZ', 'ParamEyeLOpen', 'ParamEyeROpen'])
  const mid = passwordShutPose(0.5)
  close(mid.ParamEyeLOpen ?? NaN, 0.5)
})

/** Taps at the given times (ms); returns the indices (1-based) of the taps that fired. */
function tapsAt(times: readonly number[], start: TapBurstCounter = TAP_BURST_RESET): number[] {
  let counter = start
  const fired: number[] = []
  times.forEach((at, i) => {
    const result = countTap(counter, at)
    counter = result.counter
    if (result.fired) fired.push(i + 1)
  })
  return fired
}
const burst = (n: number, from = 1000, gap = 150) => Array.from({ length: n }, (_, i) => from + i * gap)

test('tap burst: seven quick taps do nothing, the eighth sets it off', () => {
  assert.equal(TAP_BURST.taps, 8)
  assert.deepEqual(tapsAt(burst(7)), [])
  assert.deepEqual(tapsAt(burst(8)), [8])
})

test('tap burst: a gap longer than maxGapMs starts the count again', () => {
  const broken = [...burst(5), 1000 + 4 * 150 + TAP_BURST.maxGapMs + 1, ...burst(6, 2400)]
  // 5 taps, a slow one (count 1), then 6 more quick ones: 7 in a row, not 8.
  assert.deepEqual(tapsAt(broken.slice(0, 12)), [])
  assert.deepEqual(tapsAt([...broken.slice(0, 12), 2400 + 6 * 150]), [13])
  // Exactly maxGapMs apart still counts.
  assert.deepEqual(tapsAt(burst(8, 0, TAP_BURST.maxGapMs)), [8])
})

test('tap burst: no second reaction during the cooldown; keeping on tapping needs another full eight after it', () => {
  // 24 taps 150 ms apart: fires on 8; taps 9… within the cooldown (3 s → up to tap 28) are not counted.
  assert.deepEqual(tapsAt(burst(24)), [8])
  // Keep going past the cooldown: the next reaction is 8 taps after the cooldown ends.
  const long = burst(60)
  const fired = tapsAt(long)
  assert.equal(fired[0], 8)
  const cooldownEnd = long[7]! + TAP_BURST.cooldownMs
  const firstCounted = long.findIndex((at) => at >= cooldownEnd) + 1
  assert.equal(fired[1], firstCounted + 7)
})

test('tap burst mouth: opens and closes at a constant rate, closed and open poses at the ends', () => {
  close(stepTapBurstMouth(0, 1, TAP_BURST.openMs), 1)
  close(stepTapBurstMouth(1, 0, TAP_BURST.closeMs), 0)
  assert.deepEqual(tapBurstMouthPose(0), { ParamMouthOpenY: 0, mouthOpen: 0 })
  const open = tapBurstMouthPose(1)
  close(open.ParamMouthOpenY ?? NaN, TAP_BURST.mouthOpen)
  close(open.mouthOpen ?? NaN, TAP_BURST.mouthOpen)
})

test('password turn: away from the field — to the screen\'s left for the form on her right, chin up for a field below', () => {
  // Wide screen: face at the stage's middle, the password field to the right and a little lower.
  const wide = passwordTurn({ x: 450, y: 300 }, { x: 1100, y: 510 })
  assert.ok(wide)
  assert.ok(wide.angleX < -0.6 && wide.angleX >= -PASSWORD_SHUT.turnX, `angleX ${wide.angleX}`)
  assert.ok(wide.bodyX < 0)
  assert.ok(wide.angleY > 0 && wide.angleY < 0.15, `angleY ${wide.angleY}`)
  // Half screen: the form right below her.
  const stacked = passwordTurn({ x: 410, y: 120 }, { x: 410, y: 770 })
  assert.ok(stacked)
  close(stacked.angleX, 0)
  close(stacked.angleY, PASSWORD_SHUT.turnY)
  // A field above her never bows her head; no direction, no turn.
  assert.equal(passwordTurn({ x: 0, y: 500 }, { x: 0, y: 100 })?.angleY, 0)
  assert.equal(passwordTurn({ x: 5, y: 5 }, { x: 5, y: 5 }), null)
  assert.equal(passwordTurn({ x: Number.NaN, y: 0 }, { x: 1, y: 1 }), null)
})

test('password pose turns from where her head was and back there, so neither end jumps', () => {
  const from = { angleX: 0.32, angleY: -0.2, bodyX: 0.1 }
  const turn = { angleX: -0.7, angleY: 0.1, bodyX: -0.4 }
  const start = passwordShutPose(0, from, turn)
  close(start.angleX ?? NaN, from.angleX)
  close(start.angleY ?? NaN, from.angleY)
  close(start.bodyX ?? NaN, from.bodyX)
  const end = passwordShutPose(1, from, turn)
  close(end.angleX ?? NaN, turn.angleX)
  close(end.angleY ?? NaN, turn.angleY)
  // A parameter the model does not have (no `bodyX` read) is not driven.
  assert.equal('bodyX' in passwordShutPose(1, { angleX: 0, angleY: 0 }, turn), false)
  // No reading (the player does not expose its parameters): eyes and tilt only.
  assert.deepEqual(Object.keys(passwordShutPose(1, null, turn)).sort(), ['ParamAngleZ', 'ParamEyeLOpen', 'ParamEyeROpen'])
})

test('the dozing bubble sits beside her face when there is room, else above her head, else in the top right corner', () => {
  const wide = computeDozeScene(1440, 900)
  const right = dozeBubbleAnchor(wide, 1440)
  assert.equal(right.side, 'right')
  assert.ok(right.x > wide.face.x && right.y > wide.face.y, 'right of and a little below the eyes (under the z z Z)')
  const phone = { width: 200, height: 56 }
  // A 390 × 844 phone's stage (about 520 tall): room is kept above her head, so the bubble never covers her chest.
  const tall = computeDozeScene(390, 520, computeDozeCamera(390, 520, true))
  const top = dozeBubbleAnchor(tall, 390, phone)
  assert.equal(top.side, 'top')
  assert.ok(top.y - phone.height >= 0, 'inside the stage')
  // A really short stage keeps her size; the bubble goes to the corner, above her eyes.
  const short = computeDozeScene(390, 340, computeDozeCamera(390, 340, true))
  const corner = dozeBubbleAnchor(short, 390, phone)
  assert.equal(corner.side, 'corner')
  assert.ok(corner.y + phone.height < short.face.y - 10, 'above her eyes')
})

test('phone stage: room above her head for the bubble only when it costs her little size', () => {
  const roomy = computeDozeCamera(390, 520, true)
  const short = computeDozeCamera(390, 340, true)
  const head = (cam: { view: { zoom: number; cx: number; cy: number }; k: number }, h: number) =>
    modelPointToScreen(CHAERIN_V2_LANDMARKS.centerX, CHAERIN_V2_LANDMARKS.headTopY, 390, h, cam.view).y
  assert.ok(head(roomy, 520) >= DOZE_COMPACT_FRAMING.bubbleRoom - 1e-6)
  assert.ok(head(short, 340) < DOZE_COMPACT_FRAMING.bubbleRoom)
})
