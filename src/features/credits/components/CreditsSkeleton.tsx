import { SkeletonLine, SkeletonText } from '@/shared/ui/SkeletonLine'
import '@/features/credits/credits-window.css'
import '@/features/credits/invite.css'

/**
 * 내 크레딧 while its data loads, drawn on the dashboard's own classes so its sizes come from the page's CSS and not
 * from numbers kept here: the intro (badge · title · two lines of copy) beside the balance card, whose `.credits-stage`
 * and `.credits-hero` rows (eyebrow, the balance at its fluid font size, the update line, the three figures) are the
 * real ones with a bar for each text; then the activity card (title, filter, the first days). The route's loading
 * screen (PageSkeleton) and the page's own loading state.
 */
export function CreditsSkeletonBody() {
  return (
    <>
      <div className="credits-top" aria-hidden="true">
        <div className="credits-intro">
          <p className="credits-skeleton-badge"><SkeletonLine className="credits-skeleton-badge-bar" /></p>
          <p className="credits-intro-title type-hero-title"><SkeletonText className="w-[4.6em]" /></p>
          <p className="credits-intro-sub"><SkeletonText className="w-full" /><SkeletonText className="w-3/5" /></p>
        </div>
        <div className="credits-stage credits-stage--skeleton">
          <section className="credits-hero">
            <p className="credits-hero-eyebrow"><SkeletonText className="w-24" /></p>
            <p className="credits-hero-total"><SkeletonText className="w-[4.4em]" /></p>
            <p className="credits-hero-updated"><SkeletonText className="w-44" /></p>
            <dl className="credits-hero-stats">
              {[0, 1, 2].map(index => (
                <div key={index} className="credits-stat">
                  <span className="credits-stat-icon"><SkeletonLine className="size-full rounded-full" /></span>
                  <dt><SkeletonText className="w-16" /></dt>
                  <dd className="credits-stat-value"><SkeletonText className="credits-skeleton-figure" /><span className="invisible">0<span className="credits-stat-unit">크레딧</span></span></dd>
                </div>
              ))}
            </dl>
          </section>
          <div className="credit-hero-art" />
        </div>
      </div>
      <section className="credits-activity" aria-hidden="true">
        <h2 className="credits-activity-title"><SkeletonText raised className="w-44" /></h2>
        <SkeletonLine raised className="h-[42px] w-[199px]" />
        <CreditActivitySkeleton />
      </section>
    </>
  )
}

/** The activity list's first days (a day's label, then its entries), also while a filter's page loads. */
export function CreditActivitySkeleton() {
  return (
    <div className="credits-skeleton-days" aria-hidden="true">
      {[2, 1, 1].map((entries, day) => (
        <div key={day} className="credits-skeleton-day">
          <SkeletonLine raised className="h-5 w-28" />
          {Array.from({ length: entries }, (_, index) => <SkeletonLine key={index} raised className="credits-skeleton-entry" />)}
        </div>
      ))}
    </div>
  )
}

/**
 * 친구 초대 while its data loads, on the page's own classes: the hero's copy rows (the title at its fluid size, the
 * line under it) beside an art box of the art's own aspect ratio, then the progress row, the code card and the friends
 * card at their sizes. The hero's height follows `.invite-hero` (its min-height and the art's ratio), not a number here.
 */
export function InviteSkeletonBody() {
  return (
    <>
      <div className="invite-hero" aria-hidden="true">
        <div className="invite-hero-copy">
          <div className="invite-skeleton-title"><SkeletonText className="w-4/5" /><SkeletonText className="w-3/4" /></div>
          <p className="invite-skeleton-sub"><SkeletonText className="w-full" /></p>
        </div>
        <SkeletonLine className="invite-art invite-skeleton-art" />
      </div>
      <div className="invite-progress" aria-hidden="true">
        <SkeletonLine raised className="h-11 w-[123px]" />
        <SkeletonLine raised className="h-14 w-full" />
        <SkeletonLine raised className="h-12 w-[261px] rounded-full" />
      </div>
      <div className="invite-panel invite-code-panel" aria-hidden="true">
        <SkeletonLine raised className="h-[26px] w-36" />
        <SkeletonLine raised className="h-[60px] w-full" />
        <SkeletonLine raised className="h-5 w-3/5" />
      </div>
      <div className="invite-panel invite-friends" aria-hidden="true">
        <SkeletonLine raised className="h-[26px] w-40" />
        <SkeletonLine raised className="h-[66px] w-full" />
        <SkeletonLine raised className="h-[66px] w-full" />
      </div>
    </>
  )
}
