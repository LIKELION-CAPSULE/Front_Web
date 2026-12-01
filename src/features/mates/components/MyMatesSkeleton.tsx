import { SkeletonLine, SkeletonText } from '@/shared/ui/SkeletonLine'
import '@/features/mates/my-mates.css'
// The column's blocks are drawn on the real classes, so their styles come along (the page's chunk may not be here yet).
import './block-label.css'
import './mate-time-column.css'
import './mate-world.css'
import './affinity-roadmap.css'

/**
 * 내 메이트 while its data loads, on the page's own grid (`.my-mates-layout`): the mate panel on the left, the mate
 * cards above the 「함께한 시간」 column on the right. The column is the real one (`.my-mates-info`, MateTimeColumn's block
 * classes: the total, the 친밀도 로드맵 with its stage rail and cards, 최근 캡슐 taking the rest, the main action) with a
 * bar for each text, so its heights come from the same CSS at every window height and nothing here repeats a number.
 * The same body is the route's loading screen (PageSkeleton) and the page's own loading state, so neither moves when
 * the other replaces it.
 */
export function MyMatesSkeletonBody() {
  return (
    <div className="my-mates-layout" aria-hidden="true">
      <div className="my-mates-switcher-slot my-mates-skeleton-switcher">
        <SkeletonLine className="my-mates-skeleton-card" />
        <SkeletonLine className="my-mates-skeleton-card" />
      </div>
      <div className="my-mates-scene">
        <SkeletonLine className="my-mates-skeleton-panel" />
      </div>
      <div className="my-mates-info mate-game">
        <section className="mate-game-block mate-game-total">
          <SkeletonLabel width="w-16" />
          <p className="mate-game-total-value"><SkeletonText className="w-36" /></p>
          <p className="mate-game-total-meta"><SkeletonText className="w-44" /></p>
        </section>
        <section className="affinity-roadmap mate-game-block mate-game-affinity">
          <div className="affinity-roadmap-head"><SkeletonLabel width="w-12" /></div>
          <ul className="mate-world-strip-list affinity-roadmap-list">
            {[0, 1, 2, 3, 4].map(stage => (
              <li key={stage}>
                <span className="affinity-roadmap-rail">
                  <span className="affinity-roadmap-dot" />
                  {stage < 4 && <span className="affinity-roadmap-seg" />}
                </span>
                <span className="affinity-roadmap-node">
                  <span className="affinity-roadmap-thumb"><SkeletonLine className="absolute inset-0 rounded-none" /></span>
                  <span className="affinity-roadmap-card-text">
                    <span className="affinity-roadmap-card-name"><SkeletonText className="w-3/5" /></span>
                    <span className="affinity-roadmap-card-ep"><SkeletonText className="w-4/5" /></span>
                    <span className="affinity-roadmap-card-line"><SkeletonText className="w-full" /></span>
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section className="mate-game-block mate-game-recent">
          <p className="mate-game-label">
            <span><SkeletonText className="w-16" /></span>
            <span className="mate-game-label-note"><SkeletonLine className="my-mates-skeleton-toggle" /></span>
          </p>
          {/* 최근 캡슐 takes what is left of the column, as the real card does (its rows share that room). */}
          <div className="mate-game-inventory-room"><SkeletonLine className="h-8 w-full" /></div>
        </section>
        <div className="my-mates-actions mate-game-actions">
          <div className="my-mates-meet-group">
            <SkeletonLine className="h-12 w-full" />
            <div className="my-mates-profile-row"><SkeletonLine className="h-9 w-24" /></div>
          </div>
        </div>
      </div>
    </div>
  )
}

/** A block's title row (the small icon and the title) as bars. */
function SkeletonLabel({ width }: { width: string }) {
  return (
    <p className="mate-game-label">
      <span className="mate-game-label-icon"><SkeletonLine className="size-[14px] rounded-full" /></span>
      <span><SkeletonText className={width} /></span>
    </p>
  )
}
