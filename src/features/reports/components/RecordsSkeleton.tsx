import type { CSSProperties } from 'react'
import { SkeletonLine, SkeletonText } from '@/shared/ui/SkeletonLine'
import '@/features/reports/records-window.css'
import '@/features/records/contribution-grid.css'

/**
 * 내 기록 while its data loads, on the page's own classes (so a redesign moves the skeleton with the page): the period
 * tabs and date arrows, the mate chips, the overview (the mate's comment beside the numbers: the real
 * `.records-summary-grid` and its four `.records-stat-card`s, a bar for each text) and the board block — its head, the
 * week's 2D grid (the `.contribution-*` cells, so their size follows the grid's own CSS) and the selected day's head and
 * first row. The same body is the route's loading screen (PageSkeleton) and the page's own loading state.
 */
export function RecordsSkeletonBody() {
  return (
    <div aria-hidden="true">
      <div className="records-toolbar">
        <SkeletonLine className="h-9 w-[142px] rounded-full" />
        <SkeletonLine className="h-9 w-[189px] rounded-full" />
      </div>
      <div className="records-mate-chips">
        <SkeletonLine className="h-9 w-[52px] rounded-full" />
        <SkeletonLine className="h-9 w-[52px] rounded-full" />
        <SkeletonLine className="h-9 w-16 rounded-full" />
      </div>
      <div className="records-overview" data-has-comment>
        <div className="records-skeleton-comment">
          <SkeletonLine className="size-12 shrink-0 rounded-full" />
          <SkeletonLine className="records-skeleton-bubble" />
        </div>
        <div className="records-summary-grid">
          {[true, false, false, false].map((primary, index) => (
            <div key={index} className={primary ? 'records-stat-card records-stat-card--primary' : 'records-stat-card'}>
              <h2 className="records-block-title"><SkeletonText className="w-4/5" /></h2>
              <p className="records-stat-value"><SkeletonText className="w-3/5" /></p>
              {primary && <p className="records-stat-sub"><SkeletonText className="w-2/3" /></p>}
            </div>
          ))}
        </div>
      </div>
      <section className="records-block records-board-block">
        <div className="records-card-head">
          <h2 className="records-block-title"><SkeletonText className="w-24" /></h2>
          <div className="records-board-tools"><SkeletonLine className="records-skeleton-toggle" /></div>
        </div>
        <div className="contribution-grid" data-mode="week">
          <div className="contribution-scroll">
            <div className="contribution-frame" style={{ '--grid-cols': 7 } as CSSProperties}>
              <div className="contribution-body">
                <div className="contribution-cells">
                  {Array.from({ length: 7 }, (_, index) => <span key={index} className="skeleton-line contribution-cell" />)}
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="records-day-detail-slot">
          <div className="records-day-detail-slot-inner">
            <div className="records-day-detail">
              <div className="records-day-head records-day-head--skeleton">
                <p className="records-day-head-title"><SkeletonText className="w-40" /></p>
                <div className="records-day-stats">
                  {[0, 1, 2].map(index => (
                    <span key={index} className="records-day-stat">
                      <span className="records-day-stat-label"><SkeletonText className="w-12" /></span>
                      <span className="records-day-stat-value"><SkeletonText className="w-10" /></span>
                    </span>
                  ))}
                </div>
              </div>
              <ul className="records-row-list records-day-list">
                <li><div className="records-row"><span className="records-row-meta"><SkeletonText className="w-48" /></span></div></li>
              </ul>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
