import type { MateAgeRating } from '../catalog'

/** What the rating mark says, in the style of the rating boards' marks (ALL · 15 · 19). */
const RATING_MARK: Readonly<Record<MateAgeRating, string>> = { all: 'ALL', 15: '15', adult: '19' }

/**
 * The age rating as a mark: a coloured square with ALL / 15 / 19, like a film rating. Decorative: the rating's name
 * is written beside it.
 */
export function AgeRatingMark({ rating }: { rating: MateAgeRating }) {
  return (
    <span className="mate-age-mark" data-rating={rating} aria-hidden="true">
      {RATING_MARK[rating]}
    </span>
  )
}
