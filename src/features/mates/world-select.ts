import { episodeFromCode, episodeLabel, type MateWorld } from './mate-worlds.ts'

/**
 * 세계관 선택 (PM 기획 2026-12-03, 사용자 결정): each world (episode) has its own background and outfit; the user picks one
 * of the worlds already open (stage 3: EP01–03) and connects in it. The pick is 51 `PUT /mates/{id}/episode` and the next
 * 16 puts the connection there. 내 메이트 offers it; every other way in (home, …) connects in the server's own pick.
 *
 * Dependency-free (no React) so the unit tests import it directly.
 */

/** `3` → `EP03` (16 · 17 `episode`, 50 · 51 `code`). */
export const episodeCode = (episode: number) => `EP${String(episode).padStart(2, '0')}`

/**
 * The world the picker starts on: the server's next one (50 `current`) while it is open, else the newest open world; null
 * when none is open (never met).
 */
export function defaultWorldEpisode(worlds: readonly Pick<MateWorld, 'episode' | 'unlocked'>[], current: string | null | undefined): number | null {
  const open = worlds.filter(world => world.unlocked)
  const server = episodeFromCode(current)
  if (server !== null && open.some(world => world.episode === server)) return server
  return open.at(-1)?.episode ?? null
}

/**
 * The world the picker shows: the user's choice while it is still open, else the default. A choice of another mate or a
 * world that closed (another account) falls back.
 */
export function chosenWorldEpisode(worlds: readonly Pick<MateWorld, 'episode' | 'unlocked'>[], current: string | null | undefined, choice: number | null | undefined): number | null {
  if (typeof choice === 'number' && worlds.some(world => world.episode === choice && world.unlocked)) return choice
  return defaultWorldEpisode(worlds, current)
}

/**
 * Whether connecting in `episode` needs 51 first: only when it is not already the server's next one (50 `current`).
 * Without a known `current` (50 unread or failed) it always asks.
 */
export const needsEpisodePick = (episode: number, current: string | null | undefined) => episodeFromCode(current) !== episode

export const WORLD_SELECT_COPY = {
  connect: '이 세계관으로 연결',
  choose: '세계관 고르기',
  current: '지금 세계관',
  locked: (stage: number) => `${stage}단계에 열려요`,
  lockedRefused: '아직 열리지 않은 세계관이에요. 원래 세계관으로 돌려놓았어요.',
  failed: '세계관을 바꾸지 못했어요. 잠시 후 다시 시도해 주세요.',
  /** The picker's accessible name: 「세계관 고르기, 지금 EP.03 주말 오후의 카페」 */
  pickerLabel: (label: string) => `세계관 고르기, 지금 ${label}`,
  episode: episodeLabel,
} as const
