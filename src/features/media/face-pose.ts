/*
 * The face's pose and the few blendshapes the 「나」 avatar follows (mates/self-tile.ts, live2d/face-follow.ts), read by
 * the vision worker only while the avatar asks for them (`VisionRequest` `pose`), so each result carries seven numbers.
 */

/**
 * One frame, in the camera's own picture (not mirrored):
 * - `yaw` > 0: the face turns toward the picture's right (the person's own left);
 * - `pitch` > 0: the face looks up;
 * - `roll` > 0: the head tilts counterclockwise in the picture (its top toward the picture's left, the person's right);
 * - degrees; blendshape scores 0–1 (MediaPipe names: `eyeBlinkLeft` is the person's left eye).
 */
export type FacePose = {
  yaw: number
  pitch: number
  roll: number
  blinkLeft: number
  blinkRight: number
  jawOpen: number
  mouthClose: number
}

const DEG = 180 / Math.PI
const unit = (value: number) => Math.max(-1, Math.min(1, value))

/**
 * Yaw, pitch and roll from MediaPipe's facial transformation matrix (column-major 4×4, face → camera; the camera's x
 * right, y up, z toward the viewer). The rotation is read as R = Ry(yaw) · Rx(−pitch) · Rz(roll): its third column is
 * where the face points, its first where the face's x axis lies.
 */
export function eulerFromMatrix(data: ArrayLike<number>) {
  if (data.length < 16) return { yaw: 0, pitch: 0, roll: 0 }
  // Column-major: R[row][col] = data[col * 4 + row].
  const r02 = data[8]!, r12 = data[9]!, r22 = data[10]!, r10 = data[1]!, r11 = data[5]!
  return {
    yaw: Math.atan2(r02, r22) * DEG,
    pitch: Math.asin(unit(r12)) * DEG,
    roll: Math.atan2(r10, r11) * DEG,
  }
}

/** The pose of one detection: the matrix and the blendshape scores by name. */
export function facePoseFrom(matrix: ArrayLike<number>, score: (name: string) => number | undefined): FacePose {
  return {
    ...eulerFromMatrix(matrix),
    blinkLeft: score('eyeBlinkLeft') ?? 0,
    blinkRight: score('eyeBlinkRight') ?? 0,
    jawOpen: score('jawOpen') ?? 0,
    mouthClose: score('mouthClose') ?? 0,
  }
}
