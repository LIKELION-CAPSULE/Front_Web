import capsuleClosedA from '@/assets/records/floaters/capsule-closed-a.webp'
import capsuleClosedA256 from '@/assets/records/floaters/capsule-closed-a@256.webp'
import capsuleClosedB from '@/assets/records/floaters/capsule-closed-b.webp'
import capsuleClosedB256 from '@/assets/records/floaters/capsule-closed-b@256.webp'
import capsuleOpen from '@/assets/records/floaters/capsule-open.webp'
import capsuleOpen256 from '@/assets/records/floaters/capsule-open@256.webp'
import headset from '@/assets/records/floaters/headset.webp'
import headset256 from '@/assets/records/floaters/headset@256.webp'
import heart from '@/assets/records/floaters/heart.webp'
import heart256 from '@/assets/records/floaters/heart@256.webp'
import hearts from '@/assets/records/floaters/hearts.webp'
import hearts256 from '@/assets/records/floaters/hearts@256.webp'
import hourglass from '@/assets/records/floaters/hourglass.webp'
import hourglass256 from '@/assets/records/floaters/hourglass@256.webp'
import laptop from '@/assets/records/floaters/laptop.webp'
import laptop256 from '@/assets/records/floaters/laptop@256.webp'
import moon from '@/assets/records/floaters/moon.webp'
import moon256 from '@/assets/records/floaters/moon@256.webp'
import orb from '@/assets/records/floaters/orb.webp'
import sparkle from '@/assets/records/floaters/sparkle.webp'
import sparkle256 from '@/assets/records/floaters/sparkle@256.webp'
import sparkleEight from '@/assets/records/floaters/sparkle-eight.webp'
import sparkleEight256 from '@/assets/records/floaters/sparkle-eight@256.webp'
import sparkleSix from '@/assets/records/floaters/sparkle-six.webp'
import sparkleSix256 from '@/assets/records/floaters/sparkle-six@256.webp'
import type { FloaterPieceId } from './record-floater-pick'

/**
 * The glass pictures of the record card's floaters (src/assets/records/floaters, Blender renders: README there). Each
 * at 512 on its longer side and at 256 (`small`, chosen by the browser for a small box or a low-density screen); the
 * orb exists at 256 only. Which ones show where: record-floater-pick.ts.
 */
export const FLOATER_IMAGES: Record<FloaterPieceId, { src: string; small?: string }> = {
  'capsule-closed-a': { src: capsuleClosedA, small: capsuleClosedA256 },
  'capsule-closed-b': { src: capsuleClosedB, small: capsuleClosedB256 },
  'capsule-open': { src: capsuleOpen, small: capsuleOpen256 },
  headset: { src: headset, small: headset256 },
  heart: { src: heart, small: heart256 },
  hearts: { src: hearts, small: hearts256 },
  hourglass: { src: hourglass, small: hourglass256 },
  laptop: { src: laptop, small: laptop256 },
  moon: { src: moon, small: moon256 },
  orb: { src: orb },
  sparkle: { src: sparkle, small: sparkle256 },
  'sparkle-eight': { src: sparkleEight, small: sparkleEight256 },
  'sparkle-six': { src: sparkleSix, small: sparkleSix256 },
}
