import type { MateAgeRating } from '../catalog'

/** What the rating mark says, in the style of the rating boards' marks (ALL · 15 · 18). */
const RATING_MARK: Readonly<Record<MateAgeRating, string>> = { all: 'ALL', 15: '15', adult: '18' }

/**
 * The age rating as a mark: a flat coloured square with ALL / 15 / 18 in big white letters, in the style of a rating
 * board's mark. Decorative: the rating's name is given to screen readers beside it (MateDetailPage).
 */
export function AgeRatingMark({ rating }: { rating: MateAgeRating }) {
  return (
    <span className="mate-age-mark" data-rating={rating} aria-hidden="true">
      <span className="mate-age-mark-text">{RATING_MARK[rating]}</span>
    </span>
  )
}
