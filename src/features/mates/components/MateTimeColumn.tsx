import { useEffect, useMemo, useRef, useState, type ComponentProps, type CSSProperties, type ReactNode } from 'react'
import { capsulesForConnection } from '@/features/mates/capsule-jar/capsule-floor-layout'
import type { CapsuleJarTheme, CapsuleRecord } from '@/features/mates/capsule-jar/capsule-jar-types'
import { capsuleKeepsakes } from '@/features/mates/capsule-jar/capsule-moments'
import type { AffinityProgressView } from '@/features/mates/affinity-progress'
import { NumberCounter } from '@/shared/ui/number-counter/NumberCounter'
import { AnimatedDuration } from '@/shared/ui/number-counter/AnimatedDuration'
import { CapsuleEmptyState } from '@/shared/ui/CapsuleEmptyState'
import type { AffinityRoadmap as AffinityRoadmapModel } from '@/features/mates/affinity-roadmap'
import { AffinityRoadmap } from './AffinityRoadmap'
import { BlockLabel } from './BlockLabel'
import { fitRecentRows } from './recent-rows'
import { CapsuleSlot } from './CapsuleSlot'
import './mate-time-column.css'

/**
 * Recent connections shown: as many rows as the room left in the column holds (the column never scrolls; the rest
 * are in 「전체 보기」), at least one and at most `RECENT_MAX`. With the affinity card off the list simply gets
 * more rows.
 */
const RECENT_MAX = 10
/** Narrow screens (≤ 959px, stacked): the room holds up to this many rows (mate-time-column.css). */
const NARROW_ROWS = 4
/** NEW marks only the newest connections since the last visit. */
const MAX_NEW = 2


/** The rows that fit in the element and their height (measured; the element's height never depends on its rows). */
function useFittingRows(fallback: number) {
  const ref = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState({ rows: fallback, height: 40 })
  useEffect(() => {
    const room = ref.current
    if (!room || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const next = fitRecentRows(room.clientHeight, RECENT_MAX)
      setFit(previous => previous.rows === next.rows && previous.height === next.height ? previous : next)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(room)
    measure()
    return () => observer.disconnect()
  }, [])
  return [ref, fit] as const
}

/**
 * 「함께한 시간」 column beside the mate panel. Plain blocks on the report panel's glass (my-mates.css), one title style
 * (small icon + title): the total with one line of counts, the 친밀도 로드맵 (the five stages and the worlds they open,
 * AffinityRoadmap.tsx; 2026-11-29 it replaced the separate 친밀도 and 세계관 cards), the latest connections
 * (each opens its record card and lights its capsules in the scene; its title row holds 「전체 보기」) and the main
 * action.
 * No badges, ribbons or stickers.
 */
export function MateTimeColumn({
  totalSeconds,
  connections,
  connectionCount,
  capsuleCount,
  newIds,
  affinity,
  roadmap = null,
  mateName,
  theme,
  onOpen,
  onPoint,
  listToggle,
  emptyAction,
  actions,
}: {
  totalSeconds: number
  /** Connections, oldest first (as the scene gets them). */
  connections: readonly CapsuleRecord[]
  /** All connections with the mate (37 `connectionCount`); `connections` may hold only the newest of them. */
  connectionCount?: number
  capsuleCount: number
  /** Connections new since the last visit. */
  newIds: readonly string[]
  /** Null: no affinity data (feature off) — the block is left out. */
  affinity: AffinityProgressView | null
  /** 친밀도 로드맵 (2026-11-29): the stages and the worlds they open, in one card. Null: no stage (left out). */
  roadmap?: {
    roadmap: AffinityRoadmapModel; mateId: string; userId?: string | number | null; formatDuration: (seconds: number) => string
    /** 세계관 선택 (2026-12-03): the open worlds' 「이 세계관으로 연결」 (AffinityRoadmap `connectWorld`). */
    connectWorld?: ComponentProps<typeof AffinityRoadmap>['connectWorld']
  } | null
  mateName: string
  /** Mate colours of the scene's capsules. */
  theme: CapsuleJarTheme
  onOpen: (id: string) => void
  /** The pointer / focus is on a connection in the list (null: left). */
  onPoint: (id: string | null) => void
  /**
   * 「전체 보기」 in the recent block's title row, given how many listed connections the column could not show (the
   * column never scrolls), so the button can say there are more.
   */
  listToggle?: (hidden: number) => ReactNode
  /** Single action shown inside the empty recent-capsules state (capsule still + one line + one action). */
  emptyAction?: ReactNode
  actions: ReactNode
}) {
  const [pointed, setPointed] = useState<string | null>(null)
  const [roomRef, { rows: limit, height: rowHeight }] = useFittingRows(3)
  const recent = connections.slice(-limit).reverse()
  // The title's count is every connection with the mate: the server's (37 `connectionCount`; since 2026-12-01 it counts
  // only connections of a minute or more, those that leave capsules, as 54's full list in 「전체 보기」 does), else
  // the rows the column was given.
  const listed = connectionCount ?? connections.length
  // Keepsakes (milestones of the time together) by connection, the same rule as the capsules in the scene.
  const keepsakes = useMemo(() => capsuleKeepsakes(connections, capsulesForConnection), [connections])
  // NEW: the newest two connections since the last visit, not every one of them.
  const fresh = new Set(connections.filter((connection) => newIds.includes(connection.id)).slice(-MAX_NEW).map((connection) => connection.id))
  const point = (id: string | null) => {
    setPointed(id)
    onPoint(id)
  }

  return (
    <div className="my-mates-info mate-game" data-affinity={affinity ? 'true' : 'false'}>
      <section className="mate-game-block mate-game-total" data-tour="my-mates-total" aria-labelledby="my-mates-total-label">
        <BlockLabel id="my-mates-total-label" icon="clock">함께한 시간</BlockLabel>
        <p className="mate-game-total-value">
          <AnimatedDuration seconds={totalSeconds} />
        </p>
        <p className="mate-game-total-meta">
          연결 <NumberCounter value={connectionCount ?? connections.length} />회 · 캡슐 <NumberCounter value={capsuleCount} />개
        </p>
      </section>

      {roadmap && (
        <AffinityRoadmap
          className="mate-game-block mate-game-affinity"
          roadmap={roadmap.roadmap}
          mateName={mateName}
          mateId={roadmap.mateId}
          userId={roadmap.userId}
          formatDuration={roadmap.formatDuration}
          connectWorld={roadmap.connectWorld}
          tour="my-mates-affinity"
        />
      )}

      <section className="mate-game-block mate-game-recent" data-tour="my-mates-recent" aria-labelledby="my-mates-recent-label">
        <BlockLabel
          id="my-mates-recent-label"
          // The count right after the title (every listed connection, not only the rows shown); the toggle alone at the far right.
          count={listed > 0 ? listed : undefined}
          countLabel={`전체 ${listed}개`}
          note={listToggle?.(Math.max(0, listed - recent.length))}
        >
          최근 캡슐
        </BlockLabel>
        {/* Narrow screens: the room is as tall as the rows it has (up to four), not four rows' worth over one or two
            (mate-time-column.css). Wide screens ignore it: the room is what the column leaves. */}
        <div
          ref={roomRef}
          className="mate-game-inventory-room"
          style={connections.length > 0 ? ({ '--recent-listed': Math.min(connections.length, NARROW_ROWS) } as CSSProperties) : undefined}
        >
          {recent.length === 0 ? (
            <CapsuleEmptyState
              size="sm"
              className="mate-game-empty-state"
              message="아직 캡슐이 없어요."
              action={emptyAction}
            />
          ) : (
            <ul className="mate-game-inventory" style={{ '--slot-h': `${rowHeight}px` } as CSSProperties}>
              {recent.map((connection) => (
                <li key={connection.id}>
                  <CapsuleSlot
                    connection={connection}
                    theme={theme}
                    keepsakeHours={keepsakes.get(connection.id)?.hours}
                    isNew={fresh.has(connection.id)}
                    pointed={pointed === connection.id}
                    onOpen={() => onOpen(connection.id)}
                    onPoint={(on) => point(on ? connection.id : null)}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <div className="my-mates-actions mate-game-actions">{actions}</div>
    </div>
  )
}
