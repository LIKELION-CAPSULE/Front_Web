import { useEffect } from 'react'
import { useBackend } from '@/features/backend/backend-context'
import { cachedServerData, sharedKeptRead } from '@/features/backend/server-data-cache'
import { getMateEpisodes } from '@/features/backend/server-api'
import { useServerData } from '@/features/backend/use-server-data'
import { useDemo } from '@/features/demo/demo-context'
import { api } from '@/shared/api/client'
import { worldContentFromEpisodes, type MateWorldContent } from './mate-worlds'
import { preloadWorlds } from './world-image-cache'
import { WORLD_SAMPLES_ON } from './use-mate-worlds'

/** The read key of one mate's episodes (shared by the screen's read and the prefetch, so one fills the other). */
export const mateEpisodesKey = (userId: string | number, mateId: number, homeContentVersion: unknown) => `episodes:${userId}:${mateId}:${homeContentVersion}`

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
  const key = enabled && status === 'ready' && userId !== undefined && id !== null ? mateEpisodesKey(userId, id, homeContentVersion) : null
  const result = useServerData(key, async () => worldContentFromEpisodes(await getMateEpisodes(api, id!)), userId === undefined ? null : String(userId))
  // Only the answer for this key (another mate's stays out); an empty list is no content.
  const data = key !== null && result.dataKey === key ? result.data : null
  return data && data.length ? data : null
}

/**
 * Reads the other mates' episodes and decodes their pictures while the page shows one mate (idle time), so choosing
 * another mate finds its worlds in the read cache and its pictures ready: the roadmap cards do not turn empty and fill
 * in later (2026-12-01 feedback). Answers are kept under the same key as `useMateEpisodes`. Development with the local
 * mock has no 50: the planning examples' pictures are preloaded instead.
 */
export function usePrefetchOtherMateWorlds({ enabled, mates, selectedId }: {
  enabled: boolean
  mates: readonly { id: string; characterId: string }[]
  selectedId: string | undefined
}) {
  const { status, homeContentVersion } = useBackend()
  const { state } = useDemo()
  const userId = state.profile.loggedIn ? state.profile.userId : undefined
  // A stable text for the effect: the ids of the others.
  const others = mates.filter((mate) => mate.id !== selectedId).map((mate) => `${mate.id}:${mate.characterId}`).join(',')
  useEffect(() => {
    if (!enabled || !others) return
    let alive = true
    const run = () => {
      for (const entry of others.split(',')) {
        const [mateId = '', characterId = ''] = entry.split(':')
        if (import.meta.env.DEV && WORLD_SAMPLES_ON) {
          void import('./mate-world-samples').then((samples) => { if (alive) preloadWorlds(samples.sampleMateWorlds(mateId)) })
        }
        if (status !== 'ready' || userId === undefined || !/^\d+$/.test(characterId)) continue
        const id = Number(characterId)
        const key = mateEpisodesKey(userId, id, homeContentVersion)
        const kept = cachedServerData<MateWorldContent[]>(String(userId), key)
        if (kept) { preloadWorlds(kept.data); continue }
        sharedKeptRead(String(userId), key, `${key}#0`, async () => worldContentFromEpisodes(await getMateEpisodes(api, id)))
          .then((content) => { if (alive) preloadWorlds(content) }, () => {})
      }
    }
    const handle = typeof window.requestIdleCallback === 'function' ? window.requestIdleCallback(run, { timeout: 2500 }) : window.setTimeout(run, 600)
    return () => {
      alive = false
      if (typeof window.requestIdleCallback === 'function') window.cancelIdleCallback(handle)
      else window.clearTimeout(handle)
    }
  }, [enabled, others, status, userId, homeContentVersion])
}
