import type { ModelInfo } from '@/shared/api/types'
import manifest from '@/assets/avatars/posters/posters.json'
import { findAvatarPoster, type AvatarPosterManifest } from './avatar-poster-match'

/** `<key>.webp` (1x) and `<key>@2x.webp`, written by scripts/capture-avatar-posters.mjs. */
const files = import.meta.glob<string>('../../assets/avatars/posters/*.webp', { eager: true, import: 'default', query: '?url' })
const fileUrl = (name: string) => files[`../../assets/avatars/posters/${name}.webp`]

export type AvatarPoster = { key: string; src: string; srcSet: string }

/**
 * The poster for this avatar's model (its held start frame on the whole 4:5 stage), or null: no poster for this model
 * and framing (avatar-poster-match.ts), or its files are missing. The picker then uses the thumbnail as before.
 */
export function avatarPoster(model: ModelInfo | undefined): AvatarPoster | null {
  const entry = findAvatarPoster(model, manifest as unknown as AvatarPosterManifest)
  const one = entry && fileUrl(entry.key)
  const two = entry && fileUrl(`${entry.key}@2x`)
  return entry && one && two ? { key: entry.key, src: one, srcSet: `${one} 1x, ${two} 2x` } : null
}

/** Starts downloading these posters (by key) into the image cache, so a switch shows the next one at once. */
const warmed = new Set<string>()
export function preloadAvatarPosters(keys: readonly string[]) {
  if (typeof Image === 'undefined') return
  for (const key of keys) {
    const one = fileUrl(key)
    const two = fileUrl(`${key}@2x`)
    if (!one || !two || warmed.has(key)) continue
    warmed.add(key)
    const image = new Image()
    image.decoding = 'async'
    image.srcset = `${one} 1x, ${two} 2x`
    image.src = one
  }
}
