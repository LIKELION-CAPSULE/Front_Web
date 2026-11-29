/**
 * Which glass pictures drift around a connection record card, and where (RecordFloaters.tsx draws them,
 * record-floaters.ts maps the pictures to files, capsule-record-card.css places them).
 *
 * The places (slots: position, size, depth) are a fixed layout, scattered rather than in one line (2026-11-30): zigzag
 * across the free strip right of the card, and over the card's top-right and bottom-right corners (outside it, clear
 * of its text), in three sizes (large 90–120, medium 60–80, small 18–36) with mixed depth and a little blur on the
 * far ones. The picture in each slot is picked at random per record, seeded by the connection id, so the same record
 * always shows the same set (reopened or reloaded) and another record another one. Rules: no picture twice, at least
 * one capsule, two or three large objects (laptop · headset · hourglass · moon · hearts), the small slots filled with
 * sparkles and the orb. A stage-up card has more slots and leans to hearts, the open capsule and sparkles.
 *
 * With no picture twice, the four small pictures cap the small slots at four: a stage-up shows every capsule, the
 * heart, three objects and all four small ones (eleven).
 *
 * No imports: the unit tests run this file directly.
 */

export const FLOATER_CAPSULES = ['capsule-closed-a', 'capsule-closed-b', 'capsule-open'] as const
export const FLOATER_LARGE_OBJECTS = ['laptop', 'headset', 'hourglass', 'moon', 'hearts'] as const
export const FLOATER_SMALL = ['sparkle', 'sparkle-six', 'sparkle-eight', 'orb'] as const
export const FLOATER_HEART = 'heart'

export type FloaterPieceId =
  | (typeof FLOATER_CAPSULES)[number]
  | (typeof FLOATER_LARGE_OBJECTS)[number]
  | (typeof FLOATER_SMALL)[number]
  | typeof FLOATER_HEART

export type FloaterSlot = {
  id: string
  /** `large` takes a capsule, an object or the heart (at a large or a medium size); `small` a sparkle or the orb. */
  kind: 'large' | 'small'
  /**
   * Wide screens, the picture's centre, from the card's top-right corner: `x` in widths of the free strip right of
   * the card (0 = the card's edge, 1 = the screen's edge; negative = over the card, only above or below it), `y` in the
   * card's height (0 = its top, 1 = its bottom) plus `dy` px (negative above, positive below).
   */
  x: number
  y: number
  dy?: number
  /** The picture's box (its longer side) in px on a wide screen; scaled down on narrower ones. */
  size: number
  /** Parallax: 0 = still, 1 ≈ 16px at the screen's edge; nearer things move more. */
  depth: number
  /** Blur in px for the far ones. */
  blur?: number
  tilt?: number
  /** Bobbing period in seconds and its phase (a negative delay starts it midway). */
  duration?: number
  delay?: number
  /** Under 1024px, in the band above the card's top-right corner (px from that corner); omitted = hidden there. */
  narrow?: { right: number; top: number; size: number }
}

/** The regular record: 3 large and 2 medium places for capsules, objects and the heart, 4 small ones (nine). */
export const RECORD_FLOATER_SLOTS: readonly FloaterSlot[] = [
  { id: 'l1', kind: 'large', x: -0.4, y: 0, dy: -80, size: 110, depth: 1, tilt: 12, duration: 7.2, narrow: { right: 12, top: -60, size: 56 } },
  { id: 's1', kind: 'small', x: 0.84, y: 0, dy: -34, size: 28, depth: 0.6, duration: 3.6, narrow: { right: 78, top: -40, size: 24 } },
  { id: 'm1', kind: 'large', x: 0.62, y: 0.1, size: 64, depth: 0.4, blur: 0.8, tilt: -10, duration: 8.4, delay: -2, narrow: { right: 108, top: -54, size: 42 } },
  { id: 'l2', kind: 'large', x: 0.5, y: 0.44, size: 96, depth: 0.8, tilt: 8, duration: 6.4, delay: -3 },
  { id: 's2', kind: 'small', x: 0.16, y: 0.64, size: 22, depth: 0.3, blur: 1.2, duration: 5, delay: -2.2, narrow: { right: 160, top: -42, size: 20 } },
  { id: 's3', kind: 'small', x: 0.84, y: 0.7, size: 34, depth: 0.7, duration: 4.2, delay: -1.6 },
  { id: 'm2', kind: 'large', x: 0.36, y: 0.86, size: 70, depth: 0.6, tilt: -6, duration: 6.8, delay: -1 },
  { id: 'l3', kind: 'large', x: -0.95, y: 1, dy: 76, size: 104, depth: 1.1, tilt: -12, duration: 5.6, delay: -4 },
  { id: 's4', kind: 'small', x: -0.2, y: 1, dy: 28, size: 20, depth: 0.5, duration: 3.8, delay: -0.8 },
]

/**
 * A stage-up (a taller card, so less room above and below it): 3 large and 4 medium places, 4 small ones (eleven),
 * more of them in the band on a narrow screen too.
 */
export const LEVELUP_FLOATER_SLOTS: readonly FloaterSlot[] = [
  { id: 'm1', kind: 'large', x: -0.4, y: 0, dy: -46, size: 76, depth: 0.9, tilt: 12, duration: 7.2, narrow: { right: 12, top: -60, size: 54 } },
  { id: 'm2', kind: 'large', x: -1.6, y: 0, dy: -40, size: 60, depth: 0.4, blur: 0.8, tilt: -8, duration: 8, delay: -2, narrow: { right: 104, top: -56, size: 42 } },
  { id: 's1', kind: 'small', x: 0.84, y: 0.04, size: 30, depth: 0.6, duration: 3.4, narrow: { right: 72, top: -40, size: 24 } },
  { id: 'l1', kind: 'large', x: 0.5, y: 0.2, size: 104, depth: 1, tilt: 8, duration: 6.8, delay: -1, narrow: { right: 150, top: -54, size: 40 } },
  { id: 's2', kind: 'small', x: 0.16, y: 0.37, size: 24, depth: 0.3, blur: 1.2, duration: 4, delay: -1.6, narrow: { right: 196, top: -42, size: 20 } },
  { id: 'l2', kind: 'large', x: 0.52, y: 0.53, size: 98, depth: 0.7, tilt: -8, duration: 6, delay: -3 },
  { id: 's3', kind: 'small', x: 0.83, y: 0.69, size: 34, depth: 0.8, duration: 5, delay: -2.4, narrow: { right: 230, top: -46, size: 18 } },
  { id: 'm3', kind: 'large', x: 0.38, y: 0.83, size: 70, depth: 0.6, tilt: 10, duration: 5.6, delay: -4 },
  { id: 'l3', kind: 'large', x: -0.6, y: 1, dy: 44, size: 76, depth: 1.1, tilt: -12, duration: 6.2, delay: -1.2 },
  { id: 'm4', kind: 'large', x: -1.8, y: 1, dy: 40, size: 60, depth: 0.5, blur: 0.8, tilt: 6, duration: 7.4, delay: -2.8 },
  { id: 's4', kind: 'small', x: 0.88, y: 1, dy: 30, size: 22, depth: 0.7, duration: 3.8, delay: -0.8 },
]

export type PlacedFloater = { slot: FloaterSlot; piece: FloaterPieceId }

/** A small deterministic generator (FNV-1a hash of the seed → mulberry32), 0 ≤ n < 1. */
export function seededRandom(seed: string): () => number {
  let hash = 0x811c9dc5
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  let state = hash >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

/** `count` different items, each drawn by weight. */
function weightedSample<T extends string>(random: () => number, weights: ReadonlyArray<readonly [T, number]>, count: number): T[] {
  const pool = [...weights]
  const picked: T[] = []
  while (picked.length < count && pool.length) {
    const total = pool.reduce((sum, [, weight]) => sum + weight, 0)
    let roll = random() * total
    let index = pool.findIndex(([, weight]) => (roll -= weight) < 0)
    if (index < 0) index = pool.length - 1
    picked.push(pool[index]![0])
    pool.splice(index, 1)
  }
  return picked
}

function shuffle<T>(random: () => number, items: T[]): T[] {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1))
    ;[items[index], items[other]] = [items[other]!, items[index]!]
  }
  return items
}

const isCapsule = (piece: FloaterPieceId) => (FLOATER_CAPSULES as readonly string[]).includes(piece)

/**
 * The pictures for one record card: every slot of the layout with its picture. `seed` is the connection id; the same
 * seed and state always give the same set.
 */
export function pickRecordFloaters(seed: string, levelUp: boolean): PlacedFloater[] {
  const random = seededRandom(`${seed}:${levelUp ? 'levelup' : 'record'}`)
  const slots = levelUp ? LEVELUP_FLOATER_SLOTS : RECORD_FLOATER_SLOTS
  const largeSlots = slots.filter((slot) => slot.kind === 'large')
  const smallSlots = slots.filter((slot) => slot.kind === 'small')

  let large: FloaterPieceId[]
  if (levelUp) {
    // Every capsule (the open one among them) and the heart, and three objects with the hearts most likely.
    const objects = weightedSample(random, FLOATER_LARGE_OBJECTS.map((piece) => [piece, piece === 'hearts' ? 8 : 1] as const), 3)
    large = [FLOATER_HEART, ...FLOATER_CAPSULES, ...objects]
  } else {
    // One capsule (sometimes two), three objects, and the heart in the place left over.
    const capsules = weightedSample(random, FLOATER_CAPSULES.map((piece) => [piece, piece === 'capsule-open' ? 0.7 : 1] as const), random() < 0.4 ? 2 : 1)
    const objects = weightedSample(random, FLOATER_LARGE_OBJECTS.map((piece) => [piece, piece === 'hearts' ? 0.35 : 1] as const), 3)
    large = [...capsules, ...objects, FLOATER_HEART]
  }
  large = large.slice(0, largeSlots.length)
  shuffle(random, large)
  // A capsule in the first slot a narrow screen shows, so the band always has one.
  const firstNarrow = largeSlots.findIndex((slot) => slot.narrow)
  const capsuleAt = large.findIndex(isCapsule)
  if (firstNarrow >= 0 && capsuleAt >= 0 && !isCapsule(large[firstNarrow]!)) {
    ;[large[firstNarrow], large[capsuleAt]] = [large[capsuleAt]!, large[firstNarrow]!]
  }

  const small = shuffle(
    random,
    weightedSample(random, FLOATER_SMALL.map((piece) => [piece, piece === 'orb' ? (levelUp ? 0.6 : 2) : levelUp ? 3 : 1] as const), smallSlots.length),
  )

  return slots.map((slot) => ({
    slot,
    piece: slot.kind === 'large' ? large[largeSlots.indexOf(slot)]! : small[smallSlots.indexOf(slot)]!,
  }))
}
