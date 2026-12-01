import chaerinCallBgPortrait from '@/assets/characters/chaerin-call-bg/chaerin-call-bg-portrait.webp'
import chaerinCallBgLandscape from '@/assets/characters/chaerin-call-bg/chaerin-call-bg-landscape.webp'
import { BRAND_MATE_ID, MATES, type MateId } from './mate-registry.ts'

/** Fallback violet gradient shown while callBackground loads or if it fails. */
export const CALL_STAGE_GRADIENT =
  'radial-gradient(ellipse 72% 62% at 50% 42%, rgba(150, 109, 252, 0.24) 0%, rgba(107, 44, 209, 0.08) 48%, transparent 76%), linear-gradient(180deg, #161326 0%, #110f1d 100%)'

export interface CallBackgroundAssets {
  portrait: string
  landscape: string
}

/**
 * A v2 mate's still images, all rendered from its model in the same engine views (renders.json in each folder, the
 * same values for every mate), so the framing code (aliving-view.ts) lines a still and the live model up for any mate.
 * card: head → chest (home card, call fallback) · hero: head → waist (previews) · avatar: head → shoulders · full.
 */
export interface MateArtwork {
  portrait: string
  card: string
  hero: string
  avatar: string
  full: string
  /** The room behind the mate (card, previews, call). */
  callBackground: CallBackgroundAssets
}

/** The classroom room picture has no character in it; it is the shared room until a mate gets its own. */
const sharedCallBackground: CallBackgroundAssets = { portrait: chaerinCallBgPortrait, landscape: chaerinCallBgLandscape }

/**
 * Every mate's stills by file name: `src/assets/characters/<stills>/<stills>-{card,hero,avatar,full}.webp`, where
 * `<stills>` is the registry entry's folder (mate-registry.ts). 서도현 (`seojin`) has temporary stills rendered from the
 * model (scripts/render-mate-stills.mjs) until the illustrated ones arrive. No mate has its own room picture yet
 * (서도현's neighbourhood study room does not exist): all use the shared room.
 */
const stills = import.meta.glob<string>('../../assets/characters/*/*-{card,hero,avatar,full}.webp', { eager: true, import: 'default', query: '?url' })

function artworkOf(folder: string): MateArtwork {
  const still = (kind: string) => {
    const url = stills[`../../assets/characters/${folder}/${folder}-${kind}.webp`]
    if (!url) throw new Error(`Missing still ${folder}-${kind}.webp`)
    return url
  }
  return { portrait: still('card'), card: still('card'), hero: still('hero'), avatar: still('avatar'), full: still('full'), callBackground: sharedCallBackground }
}

const artworks: Readonly<Record<MateId, MateArtwork>> = Object.fromEntries(MATES.map(mate => [mate.id, artworkOf(mate.stills)])) as Record<MateId, MateArtwork>

/** The brand mate's stills (login, doze and other brand art). */
export const chaerinArtwork = artworks[BRAND_MATE_ID]

/** The bundled stills of a launch mate (undefined for others: they use the server's image). */
export function mateArtwork(id: string | undefined): MateArtwork | undefined {
  return id && Object.hasOwn(artworks, id) ? artworks[id as MateId] : undefined
}

/** The room picture behind a mate (shared room for mates without their own). */
export function mateCallBackground(id: string | undefined): CallBackgroundAssets {
  return mateArtwork(id)?.callBackground ?? sharedCallBackground
}

export function matePortrait(id: string, serverImage?: string) {
  return mateArtwork(id)?.portrait || serverImage
}

export function mateAvatar(id: string, serverImage?: string) {
  return mateArtwork(id)?.avatar || serverImage
}

export function mateHeroPortrait(id: string, serverImage?: string) {
  return mateArtwork(id)?.hero || serverImage
}
