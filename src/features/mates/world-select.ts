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

type PickWorld = Pick<MateWorld, 'episode' | 'unlocked' | 'placeholder' | 'selectable'>

/**
 * The worlds the user can connect in from 내 메이트 (2026-12-03): the open worlds the server says 51 takes now (50
 * `selectable`), and the server's own next one (50 `current`, no 51 needed). Today's server says `selectable` only once
 * all five are open, so until the backend changes that only `current` is here; the moment it does, the choice opens
 * with no change here.
 */
export function choosableWorlds<T extends PickWorld>(worlds: readonly T[], current: string | null | undefined): T[] {
  const server = episodeFromCode(current)
  return worlds.filter(world => world.unlocked && !world.placeholder && (world.selectable || world.episode === server))
}

/**
 * Whether 내 메이트 offers the choice at all (the picker beside the connect button and the cards' 「이 세계관으로
 * 연결」): only with two or more worlds to choose from. With one or none it is hidden and the connect button connects in
 * the server's own world, as before.
 */
export const offersWorldChoice = (worlds: readonly PickWorld[], current: string | null | undefined) => choosableWorlds(worlds, current).length >= 2

/**
 * The world the picker starts on: the server's next one (50 `current`) while it is open, else the newest choosable
 * world; null when there is none (the connection then goes to the server's own pick).
 */
export function defaultWorldEpisode(worlds: readonly PickWorld[], current: string | null | undefined): number | null {
  const server = episodeFromCode(current)
  if (server !== null && worlds.some(world => world.episode === server && world.unlocked)) return server
  return choosableWorlds(worlds, current).at(-1)?.episode ?? null
}

/**
 * The world the picker shows: the user's choice while it is still choosable, else the default. A choice of another
 * mate, a world that closed or one the server no longer takes falls back.
 */
export function chosenWorldEpisode(worlds: readonly PickWorld[], current: string | null | undefined, choice: number | null | undefined): number | null {
  if (typeof choice === 'number' && choosableWorlds(worlds, current).some(world => world.episode === choice)) return choice
  return defaultWorldEpisode(worlds, current)
}

/**
 * What a screen with the picker shows (내 메이트 and 메이트 상세, 2026-12-03 — one picker beside the connect button, no
 * other way in): null when the choice is not offered (50 not read yet, never met, fewer than two choosable worlds);
 * else the choosable episodes and the one shown (`choice`: the user's, kept while it is choosable).
 */
export function worldSelection({ worlds, current, ready, choice }: {
  worlds: readonly PickWorld[] | null | undefined
  current: string | null | undefined
  /** 50 read for this mate (and the screen wants the choice: a met mate, nothing still loading). */
  ready: boolean
  choice: number | null | undefined
}): { choosable: number[]; chosen: number } | null {
  if (!ready || !worlds || !offersWorldChoice(worlds, current)) return null
  const chosen = chosenWorldEpisode(worlds, current, choice)
  return chosen === null ? null : { choosable: choosableWorlds(worlds, current).map(world => world.episode), chosen }
}

/**
 * Whether connecting in `episode` needs 51 first: only when it is not already the server's next one (50 `current`).
 * Without a known `current` (50 unread or failed) it always asks.
 */
export const needsEpisodePick = (episode: number, current: string | null | undefined) => episodeFromCode(current) !== episode

export const WORLD_SELECT_COPY = {
  choose: '세계관 고르기',
  selected: '선택됨',
  current: '지금 세계관',
  locked: (stage: number) => `${stage}단계에 열려요`,
  lockedRefused: '아직 열리지 않은 세계관이에요. 원래 세계관으로 돌려놓았어요.',
  failed: '세계관을 바꾸지 못했어요. 잠시 후 다시 시도해 주세요.',
  /** The picker's accessible name: 「세계관 고르기, 지금 EP.03 주말 오후의 카페」 */
  pickerLabel: (label: string) => `세계관 고르기, 지금 ${label}`,
  episode: episodeLabel,
} as const

/**
 * The connect option for the world shown (use-connect-mate.ts `episode`): none when it is already the server's next one
 * (or nothing is chosen), else 51 with it — `onPicked` keeps 51's answer, `onLocked` puts the choice back (409).
 */
export function worldConnectOption<P>({ chosen, current, serverMateId, onPicked, onLocked }: {
  chosen: number | null | undefined
  current: string | null | undefined
  serverMateId: number | null
  onPicked?: (answer: P) => void
  onLocked?: () => void
}): { mateServerId: number; code: string; onPicked?: (answer: P) => void; onLocked?: () => void } | undefined {
  if (typeof chosen !== 'number' || serverMateId === null || !needsEpisodePick(chosen, current)) return undefined
  return { mateServerId: serverMateId, code: episodeCode(chosen), onPicked, onLocked }
}
