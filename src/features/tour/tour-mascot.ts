import winkArt from '@/assets/invite/invite-mascot-left.webp'
import cheerArt from '@/assets/invite/invite-mascot-right.webp'
import type { MascotPose } from './tour-steps'

/**
 * The tour mascot's art per pose (the 친구 초대 화면's violet-hooded mascot): `wink` (윙크·주먹, facing right) and
 * `cheer` (만세, facing left) from src/assets/invite/, and the poses in src/assets/tour-mascot/ (`<pose>.webp`,
 * transparent 400×504; its README). A pose file is picked up as it lands, with the facing given below; a pose without
 * one falls back to one of the invite two.
 */
const drawn = import.meta.glob<string>('../../assets/tour-mascot/*.webp', { eager: true, import: 'default', query: '?url' })

const fileOf = (pose: MascotPose) => drawn[`../../assets/tour-mascot/${pose}.webp`]

/** Until its own art lands. */
const FALLBACK: Readonly<Record<MascotPose, 'wink' | 'cheer'>> = {
  wink: 'wink',
  cheer: 'cheer',
  pointing: 'wink',
  explaining: 'wink',
  waving: 'cheer',
}

/** Which way the art looks (a new pose is drawn facing right, the way the guide is laid out by default). */
const FACING: Readonly<Record<MascotPose, 'left' | 'right'>> = {
  wink: 'right',
  cheer: 'left',
  pointing: 'right',
  explaining: 'right',
  waving: 'right',
}

export type MascotArt = { src: string; facing: 'left' | 'right'; pose: MascotPose }

export function mascotArt(pose: MascotPose = 'wink'): MascotArt {
  const own = fileOf(pose)
  if (own) return { src: own, facing: FACING[pose], pose }
  const fallback = FALLBACK[pose]
  return { src: fallback === 'cheer' ? cheerArt : winkArt, facing: FACING[fallback], pose: fallback }
}
