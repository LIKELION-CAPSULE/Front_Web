import { AFFINITY_STAGES } from './affinity-stages.ts'

/**
 * 세계관 (planning spec 2026-11-26; replaces the expression unlocks). Not a new story: the mate's character stays the
 * same, and each world is a place that changes the background, the outfit and the talk's context. Five per mate, opened
 * one by one with affinity Lv.1–5. The talk's prompt is the backend's alone and never reaches the screen.
 *
 * This module is the one boundary every screen goes through:
 * - The lock state of the five comes from the affinity stage alone (the server's stage in production).
 * - What the world is (its name, place, outfit, one-line introduction, background, outfit still, sample line) comes
 *   from `MateWorldContent` by episode; a world without content shows the 「준비 중」 placeholder. The name is what
 *   the screens call it (「EP.01 · 도서관에서」); without one they fall back to the place (「EP.03 · 도서관」). Since
 *   2026-11-29 the server's source is 50 `GET /mates/{id}/episodes` (`worldContentFromEpisodes`); development and the
 *   local mock also have the planning examples (mate-world-samples.ts, never bundled in production), and 37's unlocks
 *   stay a fallback (`worldContentFromServer`, once a type is named in `WORLD_UNLOCK_TYPES`).
 * - Which world a call is in is the server's (16 · 17 `episode`, call-world.ts). Picking one of the open worlds for the
 *   next connection is 51 `PUT /mates/{id}/episode` (내 메이트, 2026-12-03: world-select.ts); the other screens preview.
 *
 * Dependency-free (no React, no `import.meta`) so the unit tests import it directly.
 */

export type MateWorld = {
  id: string
  /** 1–5: 「EP.03」. */
  episode: number
  /** The place: 「도서관」 (「준비 중」 until there is content). */
  place: string
  /** The world's name: 「도서관에서」 (none: the screens name it by its place). */
  title?: string
  /** What the mate wears there, in words: 「후드티」. */
  outfit?: string
  /** One line of introduction: 「공부 중인 도현과 각자의 시간을 보내는 조용한 통화.」 */
  summary?: string
  /** Affinity stage that opens it (Lv.N). */
  unlockStage: number
  unlocked: boolean
  unlockedAt?: number
  /** The place's background picture (landscape: the cards and the detail). */
  backgroundUrl?: string
  /** The same place for a tall frame (portrait), for a screen that needs one (not used yet: e.g. a narrow call stage). */
  backgroundPortraitUrl?: string
  /** A still of the mate in that place's outfit. */
  outfitPreviewUrl?: string
  /** One line the mate might say there. */
  sampleLine?: string
  /** No content yet: the place is the 「준비 중」 placeholder. */
  placeholder: boolean
  /**
   * The server takes it as the next connection's world now (50 `selectable`, 51; 2026-12-03). Only an open world with
   * content; false when the server did not say so (an older server: picking is not offered).
   */
  selectable: boolean
}

/** What a source knows about one world; anything missing falls back to the placeholder. */
export type MateWorldContent = {
  episode: number
  id?: string
  place?: string
  title?: string
  outfit?: string
  summary?: string
  unlockStage?: number
  backgroundUrl?: string
  backgroundPortraitUrl?: string
  outfitPreviewUrl?: string
  sampleLine?: string
  unlockedAt?: number
  /** The server's own lock state, when it sends one (otherwise the stage decides). */
  unlocked?: boolean
  /** 50: 51 takes it now (the item's `selectable`, else the response's). Absent: not choosable. */
  selectable?: boolean
}

/** The raw 37 `unlocks[]` item as records-adapters.ts keeps it (type-agnostic). */
export type ServerUnlockItem = {
  id: string
  type: string
  title: string | null
  unlockStage: number | null
  assetUrl: string | null
  unlocked: boolean | null
  unlockedAt: number | null
  /** Not in the 37 contract yet: a world item that names its place apart from its `title` (the world's name). */
  place?: string | null
  outfit?: string | null
  summary?: string | null
}

export const WORLD_COUNT = AFFINITY_STAGES.length

/** The old unlock kinds the server may still send; never shown (the expression unlocks were removed). */
export const LEGACY_UNLOCK_TYPES: readonly string[] = ['EXPRESSION', 'VOICE_LINE']

/**
 * 37 `unlocks[].type` values that are worlds. Empty until the backend names it (then e.g. `['WORLD']`): until then
 * every server item is ignored and the worlds show the placeholder.
 */
export const WORLD_UNLOCK_TYPES: readonly string[] = []

export const WORLD_COPY = {
  title: '세계관',
  placeholderPlace: '준비 중',
  placeholderLine: '이 세계관은 준비하고 있어요.',
  previous: '이전 세계관',
  next: '다음 세계관',
  open: '세계관 자세히 보기',
  outfit: '이 장소의 의상',
  place: '장소',
  outfitWords: '의상',
  sampleLine: '이런 말을 해요',
  stageUp: '새 세계관이 열렸어요',
  lockedOpen: '해금 조건 보기',
  lockedTitle: '아직 해금되지 않은 세계관이에요!',
  lockedFirst: '처음 연결하면 첫 세계관이 열려요.',
} as const

/** 「EP.03」 */
/** The hue (deg) of an episode's placeholder picture (`--world-hue`): each world its own tint while it has no background. */
export const worldHue = (episode: number) => 250 + episode * 14

export const episodeLabel = (episode: number) => `EP.${String(episode).padStart(2, '0')}`

/** What a world is called: its name (「도서관에서」), or its place when it has none. */
export const worldName = (world: Pick<MateWorld, 'place' | 'title'>) => world.title?.trim() || world.place

/** 「EP.01 · 도서관에서」, or 「EP.03 · 도서관」 without a name (the placeholder shows the episode alone). */
export function worldLabel(world: Pick<MateWorld, 'episode' | 'place' | 'placeholder' | 'title'>, separator = ' · '): string {
  return world.placeholder ? episodeLabel(world.episode) : `${episodeLabel(world.episode)}${separator}${worldName(world)}`
}

/** 「4단계에서 열려요」 (1단계 세계관이 잠겨 있다면 아직 첫 연결 전이므로 「첫 연결 후 열려요」). */
export const worldLockedCaption = (unlockStage: number) =>
  unlockStage <= 1 ? '첫 연결 후 열려요' : `${unlockStage}단계에서 열려요`

/**
 * The five worlds for an affinity stage. `met`: the user has connected with the mate at least once (a mate never met,
 * or no relation, has all five locked). A content item's own `unlocked` wins over the stage.
 */
export function mateWorldsForStage(
  stage: number | null | undefined,
  { met = true, content = [] }: { met?: boolean; content?: readonly MateWorldContent[] } = {},
): MateWorld[] {
  const reached = met && typeof stage === 'number' && Number.isFinite(stage) ? stage : 0
  return AFFINITY_STAGES.map(({ stage: episode }) => {
    const item = content.find((value) => value.episode === episode)
    const unlockStage = item?.unlockStage ?? episode
    const unlocked = item?.unlocked ?? unlockStage <= reached
    const place = item?.place?.trim()
    const title = item?.title?.trim()
    const outfit = item?.outfit?.trim()
    const summary = item?.summary?.trim()
    return {
      id: item?.id ?? `world-${episode}`,
      episode,
      place: place || WORLD_COPY.placeholderPlace,
      // A name, outfit or introduction belongs to a place: the placeholder carries none.
      ...(place && title ? { title } : {}),
      ...(place && outfit ? { outfit } : {}),
      ...(place && summary ? { summary } : {}),
      unlockStage,
      unlocked,
      ...(unlocked && item?.unlockedAt !== undefined ? { unlockedAt: item.unlockedAt } : {}),
      ...(item?.backgroundUrl ? { backgroundUrl: item.backgroundUrl } : {}),
      ...(item?.backgroundPortraitUrl ? { backgroundPortraitUrl: item.backgroundPortraitUrl } : {}),
      ...(item?.outfitPreviewUrl ? { outfitPreviewUrl: item.outfitPreviewUrl } : {}),
      ...(item?.sampleLine ? { sampleLine: item.sampleLine } : {}),
      placeholder: !place,
      selectable: Boolean(unlocked && place && item?.selectable === true),
    }
  })
}

/** The world shown first: the current stage's, or the first one when none is open. */
export function initialWorldIndex(worlds: readonly MateWorld[]): number {
  let index = -1
  worlds.forEach((world, at) => {
    if (world.unlocked) index = at
  })
  return Math.max(0, index)
}

export function worldCount(worlds: readonly MateWorld[]) {
  return { unlocked: worlds.filter((world) => world.unlocked).length, total: worlds.length }
}

/**
 * 37 `unlocks[]` → world content. EXPRESSION / VOICE_LINE (and anything not in `types`) is ignored, never an error.
 * The mapping is a guess until the API is fixed: `title` → place, `unlockStage` → episode and Lv, `assetUrl` →
 * background; optional `place` / `outfit` / `summary`, when an item sends them, make `title` the world's name and
 * `place` the place. The outfit still and the sample line have no field yet.
 */
export function worldContentFromServer(
  unlocks: readonly ServerUnlockItem[] | null | undefined,
  types: readonly string[] = WORLD_UNLOCK_TYPES,
): MateWorldContent[] {
  return (unlocks ?? []).flatMap((item) => {
    if (LEGACY_UNLOCK_TYPES.includes(item.type) || !types.includes(item.type)) return []
    if (item.unlockStage === null || item.unlockStage < 1 || item.unlockStage > WORLD_COUNT) return []
    const title = text(item.title)
    const place = text(item.place)
    const outfit = text(item.outfit)
    const summary = text(item.summary)
    return [{
      id: item.id,
      episode: item.unlockStage,
      unlockStage: item.unlockStage,
      // With its own place the item's `title` is the world's name; without one it is the place (the old guess).
      ...(place ? { place, ...(title ? { title } : {}) } : title ? { place: title } : {}),
      ...(outfit ? { outfit } : {}),
      ...(summary ? { summary } : {}),
      ...(item.assetUrl ? { backgroundUrl: item.assetUrl } : {}),
      ...(item.unlocked !== null ? { unlocked: item.unlocked } : {}),
      ...(item.unlockedAt !== null ? { unlockedAt: item.unlockedAt } : {}),
    }]
  })
}

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined)

/** 16 · 17 `episode` / 50 `code` (`EP01` … `EP05`) → 1–5; anything else is null. */
export function episodeFromCode(code: unknown): number | null {
  const match = typeof code === 'string' ? /^EP0*([1-9]\d*)$/i.exec(code.trim()) : null
  const episode = match ? Number(match[1]) : NaN
  return Number.isInteger(episode) && episode >= 1 && episode <= WORLD_COUNT ? episode : null
}

/** The raw 50 item, as loose as the wire (everything optional, anything may be null or the wrong type). */
type ServerEpisodeItem = {
  code?: unknown
  title?: unknown
  unlockStage?: unknown
  unlocked?: unknown
  background?: { name?: unknown; imageUrl?: unknown } | null
  outfit?: { name?: unknown; imageUrl?: unknown } | null
  place?: unknown
  summary?: unknown
  sampleLine?: unknown
  unlockedAt?: unknown
  selectable?: unknown
}

/**
 * 50 `episodes[]` → world content (2026-11-29: the server's scenes are the worlds). The episode is the item's `code`
 * (`EP03`), else its `unlockStage`; an item with neither in 1–5 is skipped, and so is a second item for the same
 * episode. Missing fields stay missing (the screens fall back as before): no `place` → its `title`, then the background's
 * name, is the place; `background.imageUrl` is the picture, `outfit` its words and still, `unlockedAt` an ISO time.
 */
export function worldContentFromEpisodes(response: { episodes?: unknown; selectable?: unknown } | null | undefined): MateWorldContent[] {
  const items = Array.isArray(response?.episodes) ? (response.episodes as unknown[]) : []
  // Whether 51 takes an episode now (2026-12-03): the item's own `selectable`, else the response's (today's server: true
  // only once all five are open); neither sent: not choosable. The lock (`unlocked`) still applies on top (mateWorldsForStage).
  const allSelectable = typeof response?.selectable === 'boolean' ? response.selectable : undefined
  const seen = new Set<number>()
  return items.flatMap((raw) => {
    if (!raw || typeof raw !== 'object') return []
    const item = raw as ServerEpisodeItem
    const stage = typeof item.unlockStage === 'number' && Number.isInteger(item.unlockStage) ? item.unlockStage : null
    const episode = episodeFromCode(item.code) ?? (stage !== null && stage >= 1 && stage <= WORLD_COUNT ? stage : null)
    if (episode === null || seen.has(episode)) return []
    seen.add(episode)
    const background = item.background && typeof item.background === 'object' ? item.background : null
    const outfit = item.outfit && typeof item.outfit === 'object' ? item.outfit : null
    const title = text(item.title)
    const place = text(item.place) ?? title ?? text(background?.name)
    const unlockedAt = typeof item.unlockedAt === 'string' ? Date.parse(item.unlockedAt) : NaN
    const backgroundUrl = text(background?.imageUrl)
    const outfitWords = text(outfit?.name)
    const outfitPreviewUrl = text(outfit?.imageUrl)
    const summary = text(item.summary)
    const sampleLine = text(item.sampleLine)
    return [{
      episode,
      ...(text(item.code) ? { id: text(item.code) } : {}),
      ...(stage !== null && stage >= 1 ? { unlockStage: stage } : {}),
      ...(typeof item.unlocked === 'boolean' ? { unlocked: item.unlocked } : {}),
      ...(place ? { place } : {}),
      ...(place && title && title !== place ? { title } : {}),
      ...(outfitWords ? { outfit: outfitWords } : {}),
      ...(summary ? { summary } : {}),
      ...(sampleLine ? { sampleLine } : {}),
      ...(backgroundUrl ? { backgroundUrl } : {}),
      ...(outfitPreviewUrl ? { outfitPreviewUrl } : {}),
      ...(Number.isFinite(unlockedAt) ? { unlockedAt } : {}),
      ...(typeof item.selectable === 'boolean' ? { selectable: item.selectable } : allSelectable !== undefined ? { selectable: allSelectable } : {}),
    }]
  })
}

/** Only the fields that hold text (a missing one stays missing). */
function optionalText<K extends string>(fields: Record<K, unknown>): Partial<Record<K, string>> {
  const out: Partial<Record<K, string>> = {}
  for (const key of Object.keys(fields) as K[]) {
    const value = text(fields[key])
    if (value) out[key] = value
  }
  return out
}

/**
 * 21 `stageUp.unlocked[]` / 22 · 23 `relation.unlocked[]` (no ids) in the 37 item shape, for `worldContentFromServer`.
 */
export function serverItemsFromUnlocked(
  items:
    | readonly { type?: string; title?: string; unlockStage?: number; assetUrl?: string | null; place?: unknown; outfit?: unknown; summary?: unknown }[]
    | null
    | undefined,
): ServerUnlockItem[] {
  return (Array.isArray(items) ? items : []).flatMap((item, index) =>
    typeof item?.type === 'string' && item.type
      ? [{
          ...optionalText({ place: item.place, outfit: item.outfit, summary: item.summary }),
          id: `unlocked-${index}`,
          type: item.type,
          title: typeof item.title === 'string' && item.title.trim() ? item.title.trim() : null,
          unlockStage: typeof item.unlockStage === 'number' && Number.isInteger(item.unlockStage) ? item.unlockStage : null,
          assetUrl: typeof item.assetUrl === 'string' && item.assetUrl ? item.assetUrl : null,
          unlocked: true,
          unlockedAt: null,
        }]
      : [],
  )
}

/** The world a stage-up opened (`stage` is the new stage), with whatever the server said about it. */
export function worldOpenedAt(
  stage: number,
  unlocked?: Parameters<typeof serverItemsFromUnlocked>[0],
  content: readonly MateWorldContent[] = [],
): MateWorld | null {
  if (!Number.isInteger(stage) || stage < 1 || stage > WORLD_COUNT) return null
  const server = worldContentFromServer(serverItemsFromUnlocked(unlocked))
  return mateWorldsForStage(stage, { content: server.length ? server : content }).find((world) => world.unlockStage === stage) ?? null
}

/**
 * The world a stage-up opened, from the best content there is — the same order as the screens that list the worlds
 * (내 메이트, 메이트 상세): 50's episodes first; without them (loading, failed, an older server) 22 · 23 `unlocked` items,
 * then the planning examples (development only), else the 「준비 중」 placeholder.
 */
export function openedWorldFrom(
  stage: number,
  { episodes, unlocked, samples }: { episodes?: readonly MateWorldContent[] | null; unlocked?: Parameters<typeof serverItemsFromUnlocked>[0]; samples?: readonly MateWorldContent[] | null },
): MateWorld | null {
  if (episodes?.length) return worldOpenedAt(stage, undefined, episodes)
  return worldOpenedAt(stage, unlocked, samples ?? [])
}

/** 「새 세계관이 열렸어요 · EP.01 도서관에서」 (or 「… · EP.03 도서관」 without a name) */
export function worldStageUpLine(world: Pick<MateWorld, 'episode' | 'place' | 'placeholder' | 'title'>): string {
  return `${WORLD_COPY.stageUp} · ${worldLabel(world, ' ')}`
}
