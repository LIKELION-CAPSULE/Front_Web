import { useBackend } from '@/features/backend/backend-context'
import { getMateEpisodes } from '@/features/backend/server-api'
import { useServerData } from '@/features/backend/use-server-data'
import { useDemo } from '@/features/demo/demo-context'
import { api } from '@/shared/api/client'
import { worldContentFromEpisodes, type MateWorldContent } from './mate-worlds'

/**
 * 50 `GET /mates/{mateId}/episodes` as world content (mate-worlds.ts `worldContentFromEpisodes`), for the screens that
 * preview the worlds (세계관 card, its detail, the call's world chip). Signed in only; read again when the account or
 * /home changes (a stage-up refreshes /home), and shared between screens (use-server-data.ts keeps one answer per key).
 * Null while loading, when it fails (an older server without 50) or when the server lists none: the screens then keep
 * their own content (the local examples in development, 37's unlocks otherwise).
 */
export function useMateEpisodes({ enabled, mateId }: { enabled: boolean; mateId: string | null | undefined }): MateWorldContent[] | null {
  const { status, homeContentVersion } = useBackend()
  const { state } = useDemo()
  const userId = state.profile.loggedIn ? state.profile.userId : undefined
  const id = mateId && /^\d+$/.test(mateId) ? Number(mateId) : null
  const key = enabled && status === 'ready' && userId !== undefined && id !== null ? `episodes:${userId}:${id}:${homeContentVersion}` : null
  const result = useServerData(key, async () => worldContentFromEpisodes(await getMateEpisodes(api, id!)), userId === undefined ? null : String(userId))
  // Only the answer for this key (another mate's stays out); an empty list is no content.
  const data = key !== null && result.dataKey === key ? result.data : null
  return data && data.length ? data : null
}
