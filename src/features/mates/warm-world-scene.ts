import { mateArtwork } from './artwork'
import type { MateWorld } from './mate-worlds'
import { preloadWorldScene, worldSceneUrls } from './world-image-cache'

/**
 * Starts fetching a world's window pictures (its background and the mate in it) when a card is hovered, focused or
 * pressed, or for the current stage on arrival, so the window that opens next finds the bytes at hand. `mateId`: the
 * launch mate whose own still stands in a world with no outfit still of its own. Safe to call repeatedly.
 */
export function warmWorldScene(world: MateWorld | null | undefined, mateId?: string): void {
  if (!world || !world.unlocked) return
  const mateStill = world.placeholder ? undefined : mateId ? mateArtwork(mateId)?.full : undefined
  void preloadWorldScene(worldSceneUrls(world, mateStill))
}
