import { lookupCallStill, type CallStillManifest } from './call-still-lookup.ts'

/**
 * Card-view stills of each mate's production model, one per outfit (scripts/render-record-stills.mjs):
 * `src/assets/characters/<stills>/call/<outfit name>.webp` + `call.json`, where `<stills>` is the registry entry's folder
 * (mate-registry.ts). Only URLs (and the small outfit lists) are bundled: a picture is fetched when a screen shows it.
 */
const FILES = {
  root: '../../assets/characters/',
  stills: import.meta.glob<string>('../../assets/characters/*/call/*.webp', { eager: true, import: 'default', query: '?url' }),
  manifests: import.meta.glob<CallStillManifest>('../../assets/characters/*/call/call.json', { eager: true, import: 'default' }),
}

/**
 * The call screen's still of a mate wearing this connection's outfit (16 · 17 `outfit.code`; null/undefined → the
 * model's `default`): the card still's view, so it stands exactly where the live model would (`computeCallImageBox`)
 * and wears what the live model wears. Falls back to `fallback` (the mate's card still, `matePortrait`) for a mate or
 * outfit without one, e.g. 서도현, whose model has no outfits.
 */
export function callStillFor(mateId: string | undefined | null, outfitCode: string | null | undefined, fallback?: string): string | undefined {
  return lookupCallStill(FILES, mateId, outfitCode, fallback)
}
