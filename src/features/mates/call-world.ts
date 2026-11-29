import { mateWorldsForStage, WORLD_COUNT, worldLabel, type MateWorld, type MateWorldContent } from './mate-worlds.ts'

/** What the call header needs of a world: 「EP.05 하얀 채린의 방」 (its name; 「EP.05 채린의 방」 by its place without one). */
export type CallWorld = Pick<MateWorld, 'episode' | 'place' | 'placeholder' | 'title'>

function shown(world: CallWorld | null | undefined): CallWorld | null {
  if (!world || world.placeholder || !world.place.trim()) return null
  if (!Number.isInteger(world.episode) || world.episode < 1) return null
  return { episode: world.episode, place: world.place, placeholder: false, ...(world.title?.trim() ? { title: world.title } : {}) }
}

/**
 * The world the call is in, for the header chip (2026-11-28 user request: 「채린 같은 반 짝꿍 EP.03 주말 오후의 카페」).
 * The one place that decides it; null hides the chip.
 * - `episode` (2026-11-29): the episode the server picked when the connection started (16 · 17 `episode`, the same for
 *   the whole connection). It wins: the chip names that world with `content` (50's, or the local mock's planning
 *   examples), else by `place` (the background's own name); with neither, no chip. The stage never moves it.
 * - No server episode (an older server): the newest world the mate's current intimacy stage has opened (Lv.N → EP.0N,
 *   mate-worlds.ts) with the same content. The page passes the stage the titlebar's intimacy chip shows, so a 21
 *   `stageUp` during the call moves the world chip with it.
 * - No content for that world (「준비 중」), no stage, or nothing opened yet: no chip.
 */
export function callWorld({ episode, place, stage, content = [] }: {
  episode?: number | null
  place?: string | null
  stage?: number | null
  content?: readonly MateWorldContent[]
} = {}): CallWorld | null {
  if (typeof episode === 'number' && Number.isInteger(episode) && episode >= 1 && episode <= WORLD_COUNT) {
    // Every world as open: the server already put the call there.
    const world = mateWorldsForStage(WORLD_COUNT, { content }).find(value => value.episode === episode)
    return shown(world) ?? shown(place?.trim() ? { episode, place: place.trim(), placeholder: false } : null)
  }
  if (typeof stage !== 'number' || stage < 1) return null
  const opened = mateWorldsForStage(stage, { content }).filter(world => world.unlocked)
  return shown(opened.at(-1))
}

/** 「EP.05 하얀 채린의 방」 */
export const callWorldLabel = (world: CallWorld) => worldLabel(world, ' ')
