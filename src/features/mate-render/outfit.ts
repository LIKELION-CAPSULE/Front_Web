/** The v2 model's own picture (every Aliving2D model has it, even one without outfits). */
export const DEFAULT_OUTFIT = 'default'

/**
 * The outfit to wear for a server outfit code (16 · 17 `outfit.code`, 2026-11-29): one model holds every outfit
 * (backend spec PR #265), and the player lists them as `outfits: { name, label }[]`; the server's code is a `label`.
 * No code (`outfit: null`), no list, or no outfit with that label → `default`. Never throws on a strange list.
 */
export function outfitNameFor(outfits: unknown, code: string | null | undefined): string {
  if (!code || !Array.isArray(outfits)) return DEFAULT_OUTFIT
  for (const item of outfits as unknown[]) {
    if (!item || typeof item !== 'object') continue
    const { label, name } = item as { label?: unknown; name?: unknown }
    if (label === code && typeof name === 'string' && name) return name
  }
  return DEFAULT_OUTFIT
}
