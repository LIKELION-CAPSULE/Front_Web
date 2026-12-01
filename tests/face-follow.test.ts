import test from 'node:test'
import assert from 'node:assert/strict'
import { eulerFromMatrix, facePoseFrom, type FacePose } from '../src/features/media/face-pose.ts'
import {
  easeToward, eyeOpenFromBlink, FACE_FOLLOW, FaceFollower, mapFacePose, mouthOpenFromPose, OneEuroFilter,
} from '../src/features/live2d/face-follow.ts'

const RAD = Math.PI / 180
const near = (actual: number, expected: number, tolerance = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≈ ${expected}`)

/** R = Ry(yaw) · Rx(−pitch) · Rz(roll), column-major 4×4 like MediaPipe's facial transformation matrix. */
function matrix(yaw: number, pitch: number, roll: number) {
  const [y, p, r] = [yaw * RAD, -pitch * RAD, roll * RAD]
  const ry = [[Math.cos(y), 0, Math.sin(y)], [0, 1, 0], [-Math.sin(y), 0, Math.cos(y)]]
  const rx = [[1, 0, 0], [0, Math.cos(p), -Math.sin(p)], [0, Math.sin(p), Math.cos(p)]]
  const rz = [[Math.cos(r), -Math.sin(r), 0], [Math.sin(r), Math.cos(r), 0], [0, 0, 1]]
  const mul = (a: number[][], b: number[][]) => a.map((row) => b[0]!.map((_, j) => row.reduce((sum, value, k) => sum + value * b[k]![j]!, 0)))
  const m = mul(mul(ry, rx), rz)
  const data = new Array<number>(16).fill(0)
  for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) data[col * 4 + row] = m[row]![col]!
  data[15] = 1
  return data
}

const pose = (patch: Partial<FacePose> = {}): FacePose =>
  ({ yaw: 0, pitch: 0, roll: 0, blinkLeft: 0.05, blinkRight: 0.05, jawOpen: 0, mouthClose: 0, ...patch })

test('yaw, pitch and roll come back from the face matrix (each alone and together)', () => {
  for (const [yaw, pitch, roll] of [[0, 0, 0], [25, 0, 0], [-30, 0, 0], [0, 15, 0], [0, -20, 0], [0, 0, 12], [0, 0, -18], [20, -10, 8]] as const) {
    const angles = eulerFromMatrix(matrix(yaw, pitch, roll))
    near(angles.yaw, yaw, 1e-9)
    near(angles.pitch, pitch, 1e-9)
    near(angles.roll, roll, 1e-9)
  }
  assert.deepEqual(eulerFromMatrix([]), { yaw: 0, pitch: 0, roll: 0 }, 'no matrix: straight ahead')
})

test('the pose carries the four blendshapes the avatar follows (missing scores are 0)', () => {
  const scores = new Map([['eyeBlinkLeft', 0.7], ['jawOpen', 0.3], ['mouthClose', 0.1]])
  const value = facePoseFrom(matrix(10, 0, 0), (name) => scores.get(name))
  assert.equal(value.blinkLeft, 0.7)
  assert.equal(value.blinkRight, 0)
  assert.equal(value.jawOpen, 0.3)
  assert.equal(value.mouthClose, 0.1)
  near(value.yaw, 10, 1e-9)
})

test('mirror: the user turning to their right (the picture\'s left, yaw < 0) turns the avatar to the screen\'s right', () => {
  const turned = mapFacePose(pose({ yaw: -20 }))
  assert.equal(turned.angleX, 20)
  assert.ok(turned.bodyAngleX > 0 && turned.bodyAngleX < turned.angleX, 'the body follows a little')
  near(turned.bodyAngleX, 20 * FACE_FOLLOW.BODY_GAIN)
  assert.equal(mapFacePose(pose({ pitch: 12 })).angleY, 12, 'looking up looks up')
  // Counterclockwise in the camera's picture is clockwise in the mirror: ParamAngleZ > 0 on the models.
  assert.equal(mapFacePose(pose({ roll: 10 })).angleZ, 10, 'the mirrored tilt')
  // The model's range is never exceeded.
  const far = mapFacePose(pose({ yaw: -80, pitch: 70, roll: 60 }))
  assert.equal(far.angleX, FACE_FOLLOW.ANGLE_LIMIT)
  assert.equal(far.angleY, FACE_FOLLOW.ANGLE_LIMIT)
  assert.equal(far.angleZ, FACE_FOLLOW.ANGLE_LIMIT)
  assert.ok(Math.abs(far.bodyAngleX) <= FACE_FOLLOW.BODY_LIMIT)
  // A neutral off the camera's axis is the avatar's front.
  near(mapFacePose(pose({ yaw: 8, pitch: -6 }), { neutral: { yaw: 8, pitch: -6 } }).angleX, 0)
  near(mapFacePose(pose({ yaw: 8, pitch: -6 }), { neutral: { yaw: 8, pitch: -6 } }).angleY, 0)
})

test('eyes: a low score is open, a high one shut; both eyes move together unless it is a wink', () => {
  assert.equal(eyeOpenFromBlink(0), 1)
  assert.equal(eyeOpenFromBlink(FACE_FOLLOW.BLINK_OPEN), 1)
  assert.equal(eyeOpenFromBlink(FACE_FOLLOW.BLINK_CLOSED), 0)
  assert.equal(eyeOpenFromBlink(1), 0)
  const half = eyeOpenFromBlink((FACE_FOLLOW.BLINK_OPEN + FACE_FOLLOW.BLINK_CLOSED) / 2)
  near(half, 0.5)
  // Slightly different eyes close together (the more closed one).
  const together = mapFacePose(pose({ blinkLeft: 0.3, blinkRight: 0.45 }))
  assert.equal(together.eyeLOpen, together.eyeROpen)
  near(together.eyeLOpen, eyeOpenFromBlink(0.45))
  // A wink stays a wink, mirrored: the user's left eye is the avatar's right eye.
  const wink = mapFacePose(pose({ blinkLeft: 0.9, blinkRight: 0.05 }))
  assert.equal(wink.eyeROpen, 0)
  assert.equal(wink.eyeLOpen, 1)
  const apart = mapFacePose(pose({ blinkLeft: 0.3, blinkRight: 0.45 }), { syncEyes: false })
  assert.notEqual(apart.eyeLOpen, apart.eyeROpen)
})

test('mouth: jawOpen opens it, mouthClose pulls it shut, within 0–1', () => {
  assert.equal(mouthOpenFromPose(0, 0), 0)
  assert.equal(mouthOpenFromPose(FACE_FOLLOW.MOUTH_MIN, 0), 0)
  assert.equal(mouthOpenFromPose(FACE_FOLLOW.MOUTH_MIN + FACE_FOLLOW.MOUTH_SPAN, 0), 1)
  assert.equal(mouthOpenFromPose(1, 0), 1)
  assert.ok(mouthOpenFromPose(0.3, 0.3) < mouthOpenFromPose(0.3, 0))
  assert.equal(mapFacePose(pose({ jawOpen: 0.6 })).mouthOpen, 1)
})

test('One-Euro: steady input stays put, noise is damped at rest, a fast move is followed with little lag', () => {
  const still = new OneEuroFilter(FACE_FOLLOW.ANGLE_FILTER)
  let spread = 0
  for (let frame = 0; frame < 60; frame++) {
    const noisy = 10 + (frame % 2 ? 1 : -1)
    const out = still.filter(noisy, frame * 33)
    if (frame > 10) spread = Math.max(spread, Math.abs(out - 10))
  }
  assert.ok(spread < 0.4, `±1° shimmer damped to ±${spread.toFixed(2)}°`)
  const moving = new OneEuroFilter(FACE_FOLLOW.ANGLE_FILTER)
  let out = 0
  for (let frame = 0; frame <= 6; frame++) out = moving.filter(frame * 5, frame * 33) // 150°/s turn
  assert.ok(out > 30 - 8, `after 200 ms of a 150°/s turn the filter is at ${out.toFixed(1)}° of 30°`)
  assert.equal(new OneEuroFilter(FACE_FOLLOW.ANGLE_FILTER).filter(7, 100), 7, 'the first sample passes through')
})

test('easing: toward the target, never past it, under the top speed', () => {
  assert.equal(easeToward(0, 10, 0, 45), 0)
  const step = easeToward(0, 10, 33, 45)
  assert.ok(step > 0 && step < 10)
  near(easeToward(0, 100, 10, 1, 0.36), 3.6)
  assert.ok(easeToward(10, 0, 1000, 45) >= 0)
})

/** Runs the follower: samples every 33 ms, a drawn frame every 33 ms between them. */
function run(follower: FaceFollower, from: number, to: number, sample: (at: number) => FacePose | null | undefined) {
  let last = null as ReturnType<FaceFollower['read']>
  for (let at = from; at <= to; at += 33) {
    const value = sample(at)
    if (value !== undefined) follower.push(value, at)
    last = follower.read(at + 16)
  }
  return last
}

test('follower: fades in on a face, follows it within about 100 ms, fades back out when it is lost', () => {
  const follower = new FaceFollower()
  assert.equal(follower.read(0), null, 'nothing before a face')
  const first = run(follower, 0, 40, () => pose({ yaw: -20 }))
  assert.ok(first && first.weight > 0 && first.weight < 1, 'fading in')
  const settled = run(follower, 73, 400, () => pose({ yaw: -20 }))!
  assert.equal(settled.weight, 1)
  near(settled.angleX, 20, 0.5)
  // A turn: 100 ms later the avatar has covered most of it.
  const turned = run(follower, 433, 533, () => pose({ yaw: 10 }))!
  assert.ok(turned.angleX < -5, `100 ms after a 30° turn the avatar is at ${turned.angleX.toFixed(1)}° (target −10°)`)
  // Lost: fades over FADE_OUT_MS, then hands the model back (null).
  const losing = run(follower, 566, 700, () => null)!
  assert.ok(losing.weight > 0 && losing.weight < 1, 'fading out')
  assert.equal(run(follower, 733, 733 + FACE_FOLLOW.FADE_OUT_MS, () => null), null)
})

test('follower: no samples for a while (stalled detector, hidden tab) counts as lost', () => {
  const follower = new FaceFollower()
  run(follower, 0, 300, () => pose())
  assert.equal(follower.read(300 + 16)!.weight, 1)
  let value = follower.read(300 + FACE_FOLLOW.STALE_MS + 50)
  for (let at = 300 + FACE_FOLLOW.STALE_MS + 83; at < 300 + FACE_FOLLOW.STALE_MS + 50 + FACE_FOLLOW.FADE_OUT_MS + 100; at += 33) value = follower.read(at)
  assert.equal(value, null)
})

test('follower: a single wild sample never snaps the head (top speed), a still head does not shimmer (dead zone)', () => {
  const follower = new FaceFollower()
  run(follower, 0, 400, () => pose())
  const spike = run(follower, 433, 433, () => pose({ yaw: -90 }))!
  assert.ok(spike.angleX <= FACE_FOLLOW.MAX_DEGREES_PER_SECOND * 0.033 + 1e-9, `one frame moved ${spike.angleX.toFixed(1)}°`)
  // Held 20° away (outside the neutral's drift) with ±0.3° frame-to-frame noise: the head holds still.
  const calm = new FaceFollower()
  const noisy = (at: number) => pose({ yaw: 20 + (Math.round(at / 33) % 2 ? 0.3 : -0.3) })
  run(calm, 0, 1500, noisy)
  const values: number[] = []
  for (let at = 1533; at < 3000; at += 33) { calm.push(noisy(at), at); values.push(calm.read(at + 16)!.angleX) }
  const moved = Math.max(...values) - Math.min(...values)
  assert.ok(moved < 0.05, `±0.3° noise moved the head ${moved.toFixed(3)}°`)
})

test('follower: an off-axis camera drifts into the neutral; turning away is not absorbed', () => {
  const follower = new FaceFollower()
  // Sitting 8° off the camera's axis for 30 s: the avatar faces front.
  const settled = run(follower, 0, 30_000, () => pose({ yaw: 8 }))!
  assert.ok(Math.abs(settled.angleX) < 1, `after 30 s the avatar is at ${settled.angleX.toFixed(2)}°`)
  // Looking 30° away for 10 s stays a turn.
  const away = run(follower, 30_033, 40_000, () => pose({ yaw: 38 }))!
  assert.ok(away.angleX < -25, `a held turn stays at ${away.angleX.toFixed(1)}°`)
})
