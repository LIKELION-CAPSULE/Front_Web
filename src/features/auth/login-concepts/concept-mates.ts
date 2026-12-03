import type { CSSProperties } from 'react'
import { mateArtwork } from '@/features/mates/artwork'
import { mateColorStyle } from '@/features/mates/capsule-jar/capsule-jar-theme'
import { MATES, type MateId } from '@/features/mates/mate-registry'
import type { HandwritingId } from '@/features/mates/handwriting'
import chaerinWorld from '@/assets/worlds/chaerin/ep01-landscape.webp'
import chaerinWorldPortrait from '@/assets/worlds/chaerin/ep01-portrait.webp'
import dohyunWorld from '@/assets/worlds/dohyun/ep01-landscape.webp'
import dohyunWorldPortrait from '@/assets/worlds/dohyun/ep01-portrait.webp'

/**
 * Login screen concepts (/dev/login-concepts, development only): what each concept shows of a mate. Everything comes
 * from the registry and the existing assets (stills, the EP.01 world picture, the mate colour); nothing new is drawn.
 * The world pictures are development-only assets today (mate-world-samples.ts), which is fine for a prototype: the final
 * screen needs a production copy (listed in the PR).
 */
export type ConceptMate = {
  id: MateId
  name: string
  /** One line about the relation (registry `callTag`). */
  relation: string
  /** The line the concept greets with (registry `lines.greet`). */
  greeting: string
  hand: HandwritingId
  /** Head → waist still (transparent). */
  hero: string
  /** Head → chest still (transparent). */
  card: string
  /** Head → shoulders still (square). */
  avatar: string
  /** EP.01 world picture, landscape and portrait. */
  world: { landscape: string; portrait: string; place: string }
  /** `--mate-tint` / `--mate-glow` / `--mate-color-rotation` (decorative accents only). */
  colorStyle: CSSProperties
}

const WORLDS: Readonly<Record<MateId, ConceptMate['world']>> = {
  chaerin: { landscape: chaerinWorld, portrait: chaerinWorldPortrait, place: '교실' },
  dohyun: { landscape: dohyunWorld, portrait: dohyunWorldPortrait, place: '도서관' },
}

export const CONCEPT_MATES: readonly ConceptMate[] = MATES.map((mate) => {
  const art = mateArtwork(mate.id)!
  return {
    id: mate.id,
    name: mate.profile.name,
    relation: mate.profile.callTag,
    greeting: mate.lines.greet,
    hand: mate.profile.handwriting,
    hero: art.hero,
    card: art.card,
    avatar: art.avatar,
    world: WORLDS[mate.id],
    colorStyle: mateColorStyle(mate.id) as CSSProperties,
  }
})

export function conceptMate(id: string | null | undefined): ConceptMate {
  return CONCEPT_MATES.find((mate) => mate.id === id) ?? CONCEPT_MATES[0]!
}
