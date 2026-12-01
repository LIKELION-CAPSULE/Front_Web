/**
 * The one thing the tour lets the user press (the 「대화·반응」 step): the practice call's mate. The press is made in the
 * tour layer (TourMateTap.tsx: the real screen under it stays inert) and reaches the practice call (TourCallPage.tsx) as
 * this window event, which answers with the mate's small reaction — the same lines and cooldown as the real call's tap
 * (mate-tap.ts), nothing sent anywhere. Dependency-free.
 */

export const PRACTICE_TAP_EVENT = 'capsule-practice-tap'
/** The reaction line the practice call chose (`detail.text`): the tour layer reads it out, as the call itself is inert under the tour. */
export const PRACTICE_TAP_LINE_EVENT = 'capsule-practice-tap-line'

/** Tells the practice call the mate was pressed. */
export function pressPracticeMate(target: Pick<EventTarget, 'dispatchEvent'> = window) {
  target.dispatchEvent(new Event(PRACTICE_TAP_EVENT))
}

/** Tells the tour layer which line she answered with (an aria-live region there says it; the practice call is inert). */
export function announcePracticeLine(text: string, target: Pick<EventTarget, 'dispatchEvent'> = window) {
  target.dispatchEvent(new CustomEvent(PRACTICE_TAP_LINE_EVENT, { detail: { text } }))
}
