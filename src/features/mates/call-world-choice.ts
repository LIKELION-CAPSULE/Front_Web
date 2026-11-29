import type { MateWorld } from './mate-worlds.ts'

/**
 * 「고른 세계관으로 만나기」: the open world picked before 「연결하기」 (세계관 card → its detail → 연결하기), kept for that
 * one connection so the call opens in that place — its background and the titlebar's world chip (call-world.ts
 * `selected`). Kept by connection id in this tab's session storage, so a reload or a resume in the same tab keeps it and
 * any other connection (the plain 연결하기, another mate) starts in the usual room. The backend has no field for it yet:
 * the talk itself does not know the place.
 *
 * Dependency-free (no React, no `import.meta`) so the unit tests import it directly.
 */
export type CallWorldChoice = Pick<MateWorld, 'episode' | 'place' | 'placeholder' | 'title' | 'backgroundUrl' | 'backgroundPortraitUrl'>

const KEY = 'capsule-call-world:'

type Store = Pick<Storage, 'getItem' | 'setItem'>

function session(): Store | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}

/** Only what the call uses of a world, from an open one with content (a locked or 「준비 중」 world is never a choice). */
export function callWorldChoice(world: MateWorld): CallWorldChoice | null {
  if (!world.unlocked || world.placeholder) return null
  return {
    episode: world.episode,
    place: world.place,
    placeholder: false,
    ...(world.title ? { title: world.title } : {}),
    ...(world.backgroundUrl ? { backgroundUrl: world.backgroundUrl } : {}),
    ...(world.backgroundPortraitUrl ? { backgroundPortraitUrl: world.backgroundPortraitUrl } : {}),
  }
}

export function rememberCallWorld(connectionId: string, world: CallWorldChoice, store: Store | null = session()) {
  try {
    store?.setItem(KEY + connectionId, JSON.stringify(world))
  } catch {
    // Storage full or blocked: the call opens in the usual room.
  }
}

/** The world picked for this connection, or null (none, or nothing readable). */
export function recallCallWorld(connectionId: string | null | undefined, store: Store | null = session()): CallWorldChoice | null {
  if (!connectionId) return null
  try {
    const raw = store?.getItem(KEY + connectionId)
    if (!raw) return null
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object') return null
    const { episode, place, title, backgroundUrl, backgroundPortraitUrl } = value as Record<string, unknown>
    if (typeof episode !== 'number' || !Number.isInteger(episode) || episode < 1) return null
    if (typeof place !== 'string' || !place.trim()) return null
    return {
      episode,
      place,
      placeholder: false,
      ...(typeof title === 'string' && title.trim() ? { title } : {}),
      ...(typeof backgroundUrl === 'string' && backgroundUrl ? { backgroundUrl } : {}),
      ...(typeof backgroundPortraitUrl === 'string' && backgroundPortraitUrl ? { backgroundPortraitUrl } : {}),
    }
  } catch {
    return null
  }
}
