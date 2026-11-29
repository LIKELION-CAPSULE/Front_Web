import rewardCapsule from '@/assets/attendance/path/reward-capsule.webp'
import glowCapsule from '@/assets/capsule/capsule-upright.webp'
import glowCapsuleTilted from '@/assets/capsule/capsule-filled.webp'
import creditHero from '@/assets/credits/credit-hero.webp'
import pillCapsule from '@/assets/invite/invite-capsule.webp'

/**
 * The record card's floaters as data (RecordFloaters.tsx draws them; capsule-record-card.css places them).
 *
 * What drifts in the empty space between the record card and the screen's right edge: capsules, star coins and a
 * heart, slowly bobbing, shifting a little with the pointer (each by its depth), never over the card.
 *
 * Data-driven: `RECORD_FLOATERS` is the whole set. Each item names its picture (a transparent webp, or a crop of one),
 * its size, its depth and where it sits; the stylesheet only reads those. Swapping in the dedicated 3D renders (glass
 * capsule, open capsule, glass heart, four-point star — planned 2026-11-29) means changing the imports and this list.
 *
 * Placeholders until then (user decision 2026-11-29): 3D renders already in the app (출석 reward capsule, the glowing
 * capsules, 친구 초대's pill, the purple star coins cut out of the 크레딧 hero art); no 3D heart exists yet, so the
 * heart is a shaded SVG. A stage-up adds a capsule and two sparkles. Still under reduced motion.
 */
export type RecordFloater = {
  id: string
  /** The picture: a transparent image, a crop of one, or a drawn shape. */
  art:
    | { image: string }
    | { image: string; crop: { width: number; height: number; x: number; y: number; w: number; h: number } }
    | { shape: 'heart' | 'sparkle' }
  /** Width in px on a wide screen (scaled down on narrower ones). */
  size: number
  /** Wide screens: `x` 0 = the card's right edge … 1 = the screen's right edge (the item's centre); `y` 0 … 1 down the column. */
  x: number
  y: number
  /** Parallax: 0 = still, 1 ≈ 16px at the screen's edge; nearer things move more. */
  depth: number
  /** Resting rotation in degrees. */
  tilt?: number
  /** Bobbing period in seconds and its phase (a negative delay starts it midway). */
  duration?: number
  delay?: number
  /** Only on a stage-up. */
  levelUp?: boolean
  /** Under 1024px (the card full width): from the card's top-right corner, px; omitted = hidden there. */
  narrow?: { right: number; top: number; size: number }
}

const CREDIT_HERO = { width: 947, height: 691 }

export const RECORD_FLOATERS: readonly RecordFloater[] = [
  { id: 'reward', art: { image: rewardCapsule }, size: 100, x: 0.46, y: 0.13, depth: 1, tilt: 16, duration: 7.2, narrow: { right: 14, top: -58, size: 56 } },
  { id: 'glow', art: { image: glowCapsule }, size: 88, x: 0.4, y: 0.35, depth: 0.35, tilt: -8, duration: 8.4, delay: -2 },
  { id: 'coin-a', art: { image: creditHero, crop: { ...CREDIT_HERO, x: 80, y: 52, w: 166, h: 176 } }, size: 62, x: 0.62, y: 0.53, depth: 0.55, tilt: -12, duration: 6.2, delay: -1, narrow: { right: 82, top: -40, size: 34 } },
  { id: 'heart', art: { shape: 'heart' }, size: 46, x: 0.32, y: 0.68, depth: 0.9, tilt: 12, duration: 5.6, delay: -3, narrow: { right: 128, top: -30, size: 26 } },
  { id: 'pill', art: { image: pillCapsule }, size: 38, x: 0.64, y: 0.82, depth: 0.75, tilt: -30, duration: 6.8, delay: -4 },
  { id: 'coin-b', art: { image: creditHero, crop: { ...CREDIT_HERO, x: 646, y: 494, w: 172, h: 168 } }, size: 44, x: 0.36, y: 0.93, depth: 1.2, tilt: 18, duration: 5.2, delay: -2.5 },
  { id: 'glow-b', art: { image: glowCapsuleTilted }, size: 64, x: 0.7, y: 0.25, depth: 0.5, duration: 7.8, delay: -5, levelUp: true },
  { id: 'spark-a', art: { shape: 'sparkle' }, size: 16, x: 0.22, y: 0.24, depth: 0.7, duration: 3.4, levelUp: true, narrow: { right: 168, top: -44, size: 14 } },
  { id: 'spark-b', art: { shape: 'sparkle' }, size: 12, x: 0.72, y: 0.74, depth: 0.7, duration: 4.2, delay: -1.6, levelUp: true },
]
