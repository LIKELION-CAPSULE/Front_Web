import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Icon } from '@/shared/ui/Icon'
import { SkeletonLine, SkeletonText } from '@/shared/ui/SkeletonLine'
import { CAPSULE_RECORD_COPY } from '@/features/reports/capsule-record'
import '@/features/reports/capsule-record-card.css'

/**
 * The card's action row while the record loads on the screen without the site header (right after hanging up,
 * ConnectionRecordPage `bare`): the real 「홈으로」 (the way out), the 「다시 연결하기」 place still a skeleton.
 */
export function ConnectionRecordLoadingActions() {
  return (
    <div className="capsule-record-actions">
      <Link to="/" className="capsule-record-home"><Icon name="home" size={18} />{CAPSULE_RECORD_COPY.home}</Link>
      <SkeletonLine raised className="capsule-skeleton-action" />
    </div>
  )
}

/**
 * The connection record card while the record loads, row for row on the card's own classes (a bar where each text goes,
 * so every row has the real row's height): the eyebrow, the title and the date, the connection time with its list, the
 * 친밀도 head and bar with its caption, and the two actions. Used inside the page's own loading card and by the route's
 * loading screen (PageSkeleton), so the card keeps its height when the record arrives.
 */
export function ConnectionRecordCardSkeleton({ actions }: { actions?: ReactNode } = {}) {
  return (
    <>
      <div aria-hidden="true">
        <div className="capsule-record-eyebrow"><SkeletonLine raised className="h-[24px] w-48" /></div>
        <header className="capsule-record-head">
          <div className="capsule-record-title"><SkeletonText raised className="w-[8em]" /></div>
          <p className="capsule-record-date"><SkeletonText raised className="w-44" /></p>
        </header>
        <div className="capsule-record-time">
          <div className="capsule-record-hero">
            <p className="capsule-record-hero-label"><SkeletonText raised className="w-16" /></p>
            <p className="capsule-record-hero-value"><SkeletonText raised className="w-[2.4em]" /></p>
          </div>
          <div className="capsule-record-stats">
            <SkeletonText raised className="w-14" /><SkeletonText raised className="w-10" />
            <SkeletonText raised className="w-16" /><SkeletonText raised className="w-16" />
          </div>
        </div>
        <section className="capsule-record-affinity">
          <div className="capsule-record-affinity-head">
            <h2 className="capsule-record-affinity-label"><SkeletonText raised className="w-10" /></h2>
            <SkeletonText raised className="w-16" />
          </div>
          <div className="capsule-record-progress" />
          <p className="capsule-record-gauge-caption"><SkeletonText raised className="w-52" /></p>
        </section>
        {!actions && (
          <div className="capsule-record-actions">
            <SkeletonLine raised className="capsule-skeleton-action" />
            <SkeletonLine raised className="capsule-skeleton-action" />
          </div>
        )}
      </div>
      {/* The card's real action row (the screen without a header keeps its way home). */}
      {actions}
    </>
  )
}

/** The whole two-column frame with the card skeleton (the route's loading screen). */
export function ConnectionRecordSkeletonBody({ bare = false }: { bare?: boolean } = {}) {
  return (
    <div className="capsule-record">
      <div className="capsule-record-mate"><ConnectionRecordMateSkeleton /></div>
      <div className="capsule-record-result">
        <div className="capsule-record-stack">
          <section className="capsule-record-card connection-record-window"><ConnectionRecordCardSkeleton actions={bare ? <ConnectionRecordLoadingActions /> : undefined} /></section>
        </div>
      </div>
    </div>
  )
}

/** The left column while the record loads: the mate's still (a gradient) and the closing line's box under it. */
export function ConnectionRecordMateSkeleton() {
  return (
    <>
      <div className="capsule-record-mate-skeleton" aria-hidden="true" />
      <figure className="capsule-record-quote" aria-hidden="true"><SkeletonLine className="capsule-skeleton-quote" /></figure>
    </>
  )
}
