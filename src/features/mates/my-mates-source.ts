import { mergeMyMates, type MyMateConnection, type MyMateView } from '../backend/records-adapters.ts'
import type { AvailableMate } from './catalog.ts'
import { frontMateOf } from './connected-mate.ts'
import { CAPSULE_COUNT, capsulesForConnection, leavesCapsules } from './capsule-jar/capsule-floor-layout.ts'
import type { CapsuleRecord } from './capsule-jar/capsule-jar-types.ts'
import { normalizeAffinityStage } from './affinity-stages.ts'

/** 37 내 메이트 → the my-mates page (use-my-mates.ts reads it). Pure, so the tests import it directly. */

export function myMatesByLaunchMate(views: readonly MyMateView[], mates: readonly AvailableMate[]): ReadonlyMap<string, MyMateView> {
  const groups = new Map<string, MyMateView[]>()
  for (const view of views) {
    const mate = frontMateOf(String(view.serverIds[0]), view.name, mates)
    if (!mate) continue
    groups.set(mate.id, [...(groups.get(mate.id) ?? []), view])
  }
  return new Map([...groups].map(([id, entries]) => [id, mergeMyMates(entries)]))
}

/**
 * 37 `recent[]` as the capsule jar's capsules, oldest first (it stacks them in time order). The start is the server's
 * when sent (`startedAt`, requested), else estimated as the end minus the connected time (cut-off time is not in it).
 * A connection under a minute (「0분」, e.g. a start cancelled at once) leaves no capsule and is left out.
 */
export function capsulesFromConnections(connections: readonly MyMateConnection[]): CapsuleRecord[] {
  return connections
    .filter(connection => leavesCapsules(connection.connectedSeconds))
    .map(connection => ({
      id: connection.connectionId,
      startedAt: connection.startedAt ?? connection.endedAt - connection.connectedSeconds * 1000,
      endedAt: connection.endedAt,
      durationSeconds: connection.connectedSeconds,
      connectionId: connection.connectionId,
    }))
    .sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id))
}

/**
 * The 「전체 보기」 rows (newest first): 54's connections read so far as capsules, with the scene's connections (37's
 * newest five, `recent`, oldest first as the scene has them) that the list does not hold yet — each connection once
 * (54's when both have it: the server's own start). Under a minute leaves no capsule and is left out.
 */
export function listCapsules(recent: readonly CapsuleRecord[], listed: readonly MyMateConnection[]): CapsuleRecord[] {
  const byId = new Map(capsulesFromConnections(listed).map(capsule => [capsule.id, capsule]))
  for (const capsule of recent) if (!byId.has(capsule.id)) byId.set(capsule.id, capsule)
  return [...byId.values()].sort((a, b) => b.startedAt - a.startedAt || b.id.localeCompare(a.id))
}

/**
 * Capsules of all of a mate's connections. 37 lists only the newest five, so the rest is estimated from the totals with
 * the jar's own rule (capsule-floor-layout.ts): one per `minutesPerCapsule` of their time, at least `min` per connection.
 */
export function estimatedCapsuleCount(view: Pick<MyMateView, 'connectionCount' | 'totalConnectedSeconds' | 'recent'>) {
  const recent = view.recent.reduce((sum, connection) => sum + capsulesForConnection(connection.connectedSeconds), 0)
  const olderCount = Math.max(0, view.connectionCount - view.recent.length)
  if (!olderCount) return recent
  const olderSeconds = Math.max(0, view.totalConnectedSeconds - view.recent.reduce((sum, connection) => sum + connection.connectedSeconds, 0))
  return recent + Math.max(olderCount * CAPSULE_COUNT.min, Math.round(olderSeconds / 60 / CAPSULE_COUNT.minutesPerCapsule))
}

/**
 * 내 메이트의 메이트 순서 (2026-12-01 user request): 가장 친한 메이트가 앞으로 — 친밀도 단계가 높은 순, 같은 단계면 누적
 * 함께한 시간이 많은 순, 그것도 같으면 최근에 연결한 순. 서버 기록이 없는 메이트(만난 적 없음)는 맨 뒤(단계 0). 모두 같으면
 * 목록(카탈로그) 순서를 지킨다(안정 정렬).
 */
export function closenessOf(view: Pick<MyMateView, 'relation' | 'totalConnectedSeconds' | 'lastConnectedAt'> | undefined) {
  const relation = view?.relation
  // A stage sent without names (37 `stageName: null`) is still a stage; a name alone is put on the table.
  const stage = normalizeAffinityStage(relation?.stage, relation?.stageName)?.stage ?? (typeof relation?.stage === 'number' ? relation.stage : 0)
  return { stage, seconds: view?.totalConnectedSeconds ?? 0, last: view?.lastConnectedAt ?? 0 }
}

export function compareByCloseness(a: ReturnType<typeof closenessOf>, b: ReturnType<typeof closenessOf>): number {
  return b.stage - a.stage || b.seconds - a.seconds || b.last - a.last
}

/** The mates, the closest first (see `closenessOf`); `viewOf` finds a mate's 37 view. */
export function mostCloseFirst<T>(mates: readonly T[], viewOf: (mate: T) => Parameters<typeof closenessOf>[0]): T[] {
  return mates
    .map((mate) => ({ mate, closeness: closenessOf(viewOf(mate)) }))
    .sort((a, b) => compareByCloseness(a.closeness, b.closeness))
    .map((entry) => entry.mate)
}
