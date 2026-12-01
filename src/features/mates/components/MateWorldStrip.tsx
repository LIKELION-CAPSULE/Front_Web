import { useRef, useState } from 'react'
import { WORLD_COPY, WORLD_COUNT, worldCount, type MateWorld } from '@/features/mates/mate-worlds'
import { useSideScroll } from '@/features/mates/use-side-scroll'
import { cn } from '@/shared/lib/cn'
import { MateWorldDialog, MateWorldLockedDialog, MateWorldTile, MateWorldTilePlaceholder } from './MateWorldTile'

/**
 * The five worlds (EP.01–05) in one sideways row (메이트 상세, 2026-11-29 user request): the place's picture, 「EP.03 ·
 * 주말 오후의 카페」 and a line of hers on each card. The row scrolls sideways — drag it (mouse), turn the wheel over it,
 * or move with ← → between the cards (each is a button: Tab reaches them too) — and the edge with more beyond it
 * fades. An open world opens its detail (MateWorldDialog), a locked one (its picture blurred, a lock) what opens it
 * (MateWorldLockedDialog). A mate not met yet shows all five locked with the level that opens each.
 * Use: the worlds from `mateWorldsForStage` / `useMateWorlds` (use-mate-worlds.ts), `<MateWorldStrip worlds={worlds} mateName={name} mateId={id} />`.
 * `worlds` null: the five cards are still on their way (37 is loading) — the same section with placeholder cards of the
 * same size (a heading, five pictures and two lines each), so what is below the strip stays where it will be; the real
 * cards then take their place in the same element (no new entrance, only a short fade of the cards).
 */
export function MateWorldStrip({ worlds, mateName, mateId, className, tour }: {
  worlds: readonly MateWorld[] | null
  mateName: string
  /** The mate's id: her still stands in the opened world's picture (MateWorldDialog). */
  mateId?: string
  className?: string
  /** `data-tour` anchor (the service tour). */
  tour?: string
}) {
  const [detail, setDetail] = useState<MateWorld | null>(null)
  const [locked, setLocked] = useState<MateWorld | null>(null)
  const list = useRef<HTMLUListElement>(null)
  // Drag, wheel, ← → and the faded edges (use-side-scroll.ts, shared with the 친밀도 로드맵).
  const side = useSideScroll(list, worlds?.length ?? WORLD_COUNT)
  const loading = worlds === null
  // Shown after placeholders: the cards fade in (CSS), not when the strip was there from the start.
  const [afterPlaceholder, setAfterPlaceholder] = useState(loading)
  if (loading && !afterPlaceholder) setAfterPlaceholder(true)
  const { unlocked, total } = worldCount(worlds ?? [])
  const stage = Math.max(1, ...(worlds ?? []).filter((world) => world.unlocked).map((world) => world.unlockStage))

  return (
    <section
      className={cn('mate-world-strip', className)}
      aria-labelledby="mate-world-strip-title"
      aria-busy={loading || undefined}
      // The tour points at the real cards only (a placeholder is not what a step describes).
      data-tour={loading ? undefined : tour}
      data-loading={loading || undefined}
      data-after-placeholder={!loading && afterPlaceholder ? '' : undefined}
    >
      <p className="mate-world-strip-head">
        <span id="mate-world-strip-title">{WORLD_COPY.title}</span>
        {loading ? (
          // The count's own box (hidden text), so the heading keeps the real one's height.
          <span aria-hidden="true" className="mate-world-strip-count mate-world-strip-count-placeholder skeleton-line">
            0 / {WORLD_COUNT}
          </span>
        ) : (
          <span className="mate-world-strip-count">
            {unlocked} / {total}
            <span className="sr-only">개 열림</span>
          </span>
        )}
      </p>
      {loading && <span role="status" className="sr-only">세계관을 불러오고 있어요.</span>}
      <ul
        ref={list}
        className="mate-world-strip-list"
        aria-hidden={loading || undefined}
        inert={loading || undefined}
        {...side.props}
      >
        {worlds
          ? worlds.map((world) => (
              <li key={world.id}>
                <MateWorldTile world={world} layout="card" mateId={mateId} onOpen={setDetail} onLocked={setLocked} />
              </li>
            ))
          : Array.from({ length: WORLD_COUNT }, (_, index) => (
              <li key={index}>
                <MateWorldTilePlaceholder />
              </li>
            ))}
      </ul>
      {detail && <MateWorldDialog world={detail} mateName={mateName} mateId={mateId} onClose={() => setDetail(null)} />}
      {locked && <MateWorldLockedDialog world={locked} stage={stage} onClose={() => setLocked(null)} />}
    </section>
  )
}
