import type { AvatarItem } from '../../shared/api/types.ts'

export type CurrentAvatar = {
  /** The avatar the account has, as the picker and the save see it (undefined: unknown, or no longer offered). */
  current: number | undefined
  /** The account's avatar is not among the choices any more (the server took it off the list). */
  removed: boolean
  /** The picker's choices: a 「현재 아바타」 entry first when the account's avatar is unknown. */
  choices: AvatarItem[]
}

/**
 * The account settings' current avatar (ProfileEditor). The server's `avatarId` wins, else the loaded choice whose
 * thumbnail is the profile image. An avatar the server no longer lists (removed, e.g. 2026-12-01) is shown as the
 * list's first avatar (the default) and is never saved by itself: `current` is undefined, so PATCH /me leaves
 * `avatarId` out unless the user picks one — the server moves such accounts itself.
 */
export function resolveCurrentAvatar(avatarId: number | undefined, avatars: readonly AvatarItem[], profileImage: string | undefined): CurrentAvatar {
  const known = avatarId ?? avatars.find(avatar => avatar.thumbnailUrl === profileImage)?.id
  const removed = known !== undefined && avatars.length > 0 && !avatars.some(avatar => avatar.id === known)
  if (removed) return { current: undefined, removed, choices: [...avatars] }
  return {
    current: known,
    removed,
    choices: known === undefined ? [{ id: 0, name: '현재 아바타', thumbnailUrl: profileImage }, ...avatars] : [...avatars],
  }
}
