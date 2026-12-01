import type { FacePose } from './face-pose.ts'

export type FacePoseListener = (pose: FacePose | null, at: number) => void

/**
 * The face's pose for whoever follows it (the 「나」 avatar, mates/components/SelfTileBody.tsx). While anyone follows,
 * MediaProvider runs the face detector at `TRACK_FACE_INTERVAL_MS` with the camera on, whatever the study phase, and
 * publishes each frame's pose (`null`: no face in it). Nobody following: nothing extra runs.
 */
export class FaceTracking {
  private readonly followers = new Set<FacePoseListener>()
  private readonly listeners = new Set<() => void>()

  /** Starts following; returns the stop. */
  follow(listener: FacePoseListener) {
    this.followers.add(listener)
    if (this.followers.size === 1) this.listeners.forEach((notify) => notify())
    return () => {
      if (!this.followers.delete(listener) || this.followers.size) return
      this.listeners.forEach((notify) => notify())
    }
  }
  /** Whether anyone follows (useSyncExternalStore). */
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  getSnapshot = () => this.followers.size > 0

  publish(pose: FacePose | null, at: number) {
    for (const follower of this.followers) follower(pose, at)
  }
}
