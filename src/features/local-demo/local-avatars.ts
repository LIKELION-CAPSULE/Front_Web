import type { AvatarItem } from '../../shared/api/types.ts'
import { MOCK_AVATAR_URLS } from '../review/mock-avatars.ts'

/**
 * The five Live2D sample avatars for local development (Cubism, "Live2D 오리지널 캐릭터" free material license) served by the dev server from
 * `local-assets/avatars/` (server/local-assets.ts). Development only: this module is reached only from the local demo
 * (`import.meta.env.DEV`), so neither the paths nor the model names end up in a production bundle. In production the
 * backend sends each avatar's `model` and `thumbnailUrl` (`GET /api/avatars`).
 *
 * Framing (`scale`, `offsetX`, `offsetY`) is read by the Live2D stage as: fit the whole model inside the preview
 * (contain), multiply by `scale`, then move its center by `offsetX`/`offsetY` percent of the preview's width/height.
 * The preview keeps a 4:5 frame everywhere (onboarding, account settings), so one set of values fits both. Values put
 * every face at the same height with the upper body down to the waist. docs/MY_PAGE.md keeps the same table for the
 * backend. Production lists other models (GET /api/avatars: 기본 아바타 = Haru, 히요리; docs/MY_PAGE.md).
 */
export const LOCAL_AVATAR_BASE = '/__local-assets/avatars'

type LocalAvatar = { id: number; key: string; name: string; model: string; scale: number; offsetX: number; offsetY: number }

/**
 * Ids are fixed per avatar, so a removed one never hands its id to another: 990403 was an avatar taken out on
 * 2026-12-01 (a Live2D collaboration character, not licensed for this service). A local account that still has it
 * shows how the app copes with a chosen avatar the server no longer lists.
 */
export const LOCAL_AVATARS: readonly LocalAvatar[] = [
  { id: 990401, key: 'hiyori', name: '히요리', model: 'hiyori_ko/hiyori_pro/runtime/hiyori_pro_t11.model3.json', scale: 2.35, offsetX: 0, offsetY: 60 },
  { id: 990402, key: 'haru', name: '하루', model: 'haru_greeter_ja/runtime/haru_greeter_t05.model3.json', scale: 2.64, offsetX: 0, offsetY: 81 },
  { id: 990404, key: 'chitose', name: '치토세', model: 'chitose_ja/runtime/chitose.model3.json', scale: 2.2, offsetX: 0, offsetY: 54 },
  { id: 990405, key: 'epsilon', name: '엡실론', model: 'epsilon_ja/epsilon_pro/runtime/Epsilon.model3.json', scale: 1.65, offsetX: 0, offsetY: 29 },
  { id: 990406, key: 'wanko', name: '완코', model: 'wanko_ja/runtime/wanko_touch.model3.json', scale: 1.56, offsetX: 0, offsetY: -8 },
]
/** Index of an avatar id in LOCAL_AVATARS; the first avatar (the default) for an unknown or missing id. */
const indexOf = (avatarId: number | undefined) => Math.max(0, LOCAL_AVATARS.findIndex(avatar => avatar.id === avatarId))

const thumbnailPath = (key: string) => `${LOCAL_AVATAR_BASE}/thumbnails/${key}.png`
/** Silhouette used until `scripts/capture-avatar-thumbnails.mjs` has written the avatar's PNG. */
const silhouette = (index: number) => MOCK_AVATAR_URLS[index % MOCK_AVATAR_URLS.length]!

/** Keys whose generated thumbnail exists (filled by `resolveLocalAvatarThumbnails`). */
const found = new Set<string>()
let checked: Promise<void> | null = null

/** Checks once which thumbnails exist (HEAD through the page's real fetch); missing ones stay silhouettes. */
export function resolveLocalAvatarThumbnails(fetcher: typeof fetch, origin: string): Promise<void> {
  checked ??= Promise.all(LOCAL_AVATARS.map(async avatar => {
    try {
      const response = await fetcher(new URL(thumbnailPath(avatar.key), origin).href, { method: 'HEAD' })
      if (response.ok) found.add(avatar.key)
    } catch { /* Keep the silhouette. */ }
  })).then(() => undefined)
  return checked
}

export function localAvatarThumbnail(index: number): string {
  const avatar = LOCAL_AVATARS[index]
  return avatar && found.has(avatar.key) ? thumbnailPath(avatar.key) : silhouette(index)
}

/** `GET /avatars` in the backend's shape. */
export function localAvatarItems(): AvatarItem[] {
  return LOCAL_AVATARS.map((avatar, index) => ({
    id: avatar.id,
    name: avatar.name,
    thumbnailUrl: localAvatarThumbnail(index),
    model: { modelJsonUrl: `${LOCAL_AVATAR_BASE}/${avatar.model}`, scale: avatar.scale, offsetX: avatar.offsetX, offsetY: avatar.offsetY },
  }))
}

/** The profile image for an avatar id (the first avatar when the id is unknown). */
export function localAvatarImage(avatarId: number | undefined): string {
  return localAvatarThumbnail(indexOf(avatarId))
}

/** 16 · 17 `avatar` (the connection's avatar figure, as the backend sends it): the chosen avatar's model. */
export function localAvatarFigure(avatarId: number | undefined) {
  const item = localAvatarItems()[indexOf(avatarId)]!
  return { id: item.id, name: item.name, profileImageUrl: item.thumbnailUrl, ...item.model }
}
