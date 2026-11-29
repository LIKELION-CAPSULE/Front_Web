import { AFFINITY_STAGES } from './affinity-stages.ts'
import type { MateWorld } from './mate-worlds.ts'

/**
 * 친밀도 로드맵 (2026-11-29 team feedback): the five stages as one road — reached (✓), the current one, and the ones still
 * locked — each with the world (EP) it opens, so 「이 단계에서 이 에피소드가 열린다」 reads at a glance.
 *
 * What comes from where (nothing is made up):
 * - The current stage, its name, the next stage's name, the seconds left to it and the progress inside the stage are the
 *   server's (37 `relation`; 21 / 22 for the calls). They win over the table.
 * - The other stages' names and hours come from the front-end table (affinity-stages.ts, beta PRD). The server sends no
 *   full table, and its names can differ (production 2026-11: its stage 2 is 「친한 사이」), so a stage the server has
 *   not named shows the table's name, and the table's hours are only 「about」 (`estimated`).
 * - The stage's span (「3시간 12분 / 5시간」): the table's span when it agrees with the server's seconds left and progress
 *   (within 10%), else the span the server's own numbers give (`left ÷ (1 − progress)`), else none (only what is left).
 *
 * Dependency-free (no React, no `import.meta`) so the unit tests import it directly.
 */

export type RoadmapStageState = 'done' | 'current' | 'locked'

export type RoadmapStage = {
  stage: number
  name: string
  state: RoadmapStageState
  /** The name is the server's (the current and the next stage when it sends them), not the table's. */
  serverName: boolean
  /** Hours of time together that open it (the table's: an estimate). Null for the first stage. */
  hours: number | null
  /** The world (episode) this stage opens, when there is one. */
  world: MateWorld | null
}

export type RoadmapProgress = {
  /** 0–1 inside the current stage. */
  ratio: number
  /** Seconds left to the next stage (the server's). */
  leftSeconds: number | null
  /** Seconds the current stage takes in all, and how many of them are done (when known). */
  spanSeconds: number | null
  doneSeconds: number | null
}

export type AffinityRoadmap = {
  stages: RoadmapStage[]
  current: number
  /** The last stage is reached. */
  top: boolean
  progress: RoadmapProgress | null
}

export type RoadmapRelation = {
  stage: number
  stageName: string
  nextStageName?: string | null
  /** Seconds to the next stage (server `nextStageSeconds`, `nextLevelSeconds` here). */
  nextLevelSeconds?: number | null
  /** 0–1. */
  stageProgress?: number | null
}

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

/** The current stage's span, from the table when it agrees with the server's numbers, else from the server's numbers. */
function stageSpan(stage: number, left: number | null, ratio: number | null): number | null {
  const here = AFFINITY_STAGES.find((item) => item.stage === stage)
  const next = AFFINITY_STAGES.find((item) => item.stage === stage + 1)
  const table = here && next ? (next.hours - here.hours) * 3600 : null
  if (left === null) return null
  const fromServer = ratio !== null && ratio < 1 ? left / (1 - ratio) : null
  if (table !== null && table >= left) {
    if (fromServer === null || Math.abs(fromServer - table) <= table * 0.1) return table
  }
  return fromServer !== null && fromServer >= left ? fromServer : null
}

export function affinityRoadmap(relation: RoadmapRelation, worlds: readonly MateWorld[] = []): AffinityRoadmap {
  const top = AFFINITY_STAGES.length
  const current = Math.min(top, Math.max(1, Math.round(relation.stage)))
  const stages: RoadmapStage[] = AFFINITY_STAGES.map((item) => {
    const isCurrent = item.stage === current
    const isNext = item.stage === current + 1
    const serverName = isCurrent ? relation.stageName?.trim() : isNext ? relation.nextStageName?.trim() : ''
    return {
      stage: item.stage,
      name: serverName || item.name,
      state: item.stage < current ? 'done' : isCurrent ? 'current' : 'locked',
      serverName: Boolean(serverName),
      hours: item.stage === 1 ? null : item.hours,
      world: worlds.find((world) => world.unlockStage === item.stage) ?? null,
    }
  })
  const ratio = finite(relation.stageProgress) ? Math.max(0, Math.min(1, relation.stageProgress)) : null
  const left = finite(relation.nextLevelSeconds) && relation.nextLevelSeconds >= 0 ? relation.nextLevelSeconds : null
  let progress: RoadmapProgress | null = null
  if (current >= top) {
    progress = { ratio: 1, leftSeconds: null, spanSeconds: null, doneSeconds: null }
  } else if (ratio !== null || left !== null) {
    const span = stageSpan(current, left, ratio)
    const done = span !== null && left !== null ? Math.max(0, span - left) : null
    progress = {
      ratio: ratio ?? (span !== null && done !== null ? done / span : 0),
      leftSeconds: left,
      spanSeconds: span,
      doneSeconds: done,
    }
  }
  return { stages, current, top: current >= top, progress }
}

/**
 * What opens a stage, in words: reached / where the user is / 「N시간 M분 더 함께하면」 for the next one (the server's
 * time) / 「함께한 시간 약 15시간」 for the ones after it (the table's, so 「약」).
 */
export function roadmapCondition(item: RoadmapStage, roadmap: AffinityRoadmap, formatDuration: (seconds: number) => string): string {
  if (item.stage === 1) return '처음 연결하면 시작해요'
  if (item.state === 'done') return '달성했어요'
  if (item.state === 'current') {
    if (roadmap.top) return '가장 가까운 사이가 됐어요'
    const left = roadmap.progress?.leftSeconds
    return left !== null && left !== undefined && left > 0 ? `지금 단계 · 다음 단계까지 ${formatDuration(left)}` : '지금 단계'
  }
  const left = roadmap.progress?.leftSeconds
  if (item.stage === roadmap.current + 1 && left !== null && left !== undefined && left > 0) return `${formatDuration(left)} 더 함께하면 열려요`
  return item.hours !== null ? `함께한 시간 약 ${item.hours}시간이 되면 열려요` : '친밀도가 오르면 열려요'
}

/**
 * One short line under a stage's card: 「달성」 / now 「친한 친구까지 1시간 30분」 (the server's time) / the next one
 * 「친한 친구에서 열려요」 (the time left is on the current card beside it, user decision 2026-11-29) / later
 * 「함께한 시간 약 15시간」 (the table's, so 「약」).
 */
export function roadmapCardLine(item: RoadmapStage, roadmap: AffinityRoadmap, formatDuration: (seconds: number) => string): string {
  const left = roadmap.progress?.leftSeconds
  const hasLeft = left !== null && left !== undefined && left > 0
  if (item.state === 'done') return '달성'
  if (item.state === 'current') {
    if (roadmap.top) return '가장 가까운 사이'
    const next = roadmap.stages.find((value) => value.stage === item.stage + 1)
    return hasLeft ? `${next ? `${next.name}까지` : '다음 단계까지'} ${formatDuration(left!)}` : item.stage === 1 ? '처음 만남' : '지금 단계'
  }
  if (item.stage === roadmap.current + 1) return `${item.name}에서 열려요`
  return item.hours !== null ? `함께한 시간 약 ${item.hours}시간` : '친밀도가 오르면'
}

/** The roadmap stage a world belongs to (for the detail's 「이 단계에서 열려요」). */
export function roadmapStageOf(roadmap: AffinityRoadmap, stage: number): RoadmapStage | null {
  return roadmap.stages.find((item) => item.stage === stage) ?? null
}

/** `capsule-affinity-seen:<user>:<mate>`: the stage this browser last showed for that mate (the stage-up plays once). */
export const AFFINITY_SEEN_PREFIX = 'capsule-affinity-seen:'

type Store = Pick<Storage, 'getItem' | 'setItem'>

/**
 * The stages reached since this browser last showed the mate (`from` < `to`), then remembers `to`. The first visit
 * (nothing stored) only remembers: nothing plays. Storage blocked or broken: nothing plays, nothing throws.
 */
export function takeStageUp(store: Store | null, user: string | number | null | undefined, mate: string, stage: number): { from: number; to: number } | null {
  if (!store || user === null || user === undefined || user === '' || !mate || !Number.isInteger(stage) || stage < 1) return null
  const key = `${AFFINITY_SEEN_PREFIX}${user}:${mate}`
  try {
    const raw = store.getItem(key)
    const before = raw === null ? Number.NaN : Number(raw)
    if (!Number.isInteger(before) || before < 1) {
      store.setItem(key, String(stage))
      return null
    }
    if (before !== stage) store.setItem(key, String(stage))
    return before < stage ? { from: before, to: stage } : null
  } catch {
    return null
  }
}
