import { lazy, Suspense, useState, type CSSProperties, type ReactNode } from 'react'
import { BANKBOOK_MOTION, type BankbookMotion } from './bankbook-motion.ts'

/** Development only: the slider panel (its own chunk, never in a production build). */
const BankbookTuner = import.meta.env.DEV ? lazy(() => import('../components/BankbookTuner')) : null

/**
 * The bankbook's motion for 내 크레딧: BANKBOOK_MOTION, and in development a slider panel that edits a copy live.
 * `replay` changes when the panel asks to play the entry again (key the stage with it); `stageStyle` carries the
 * card's delay to the CSS.
 */
export function useBankbookMotion(): {
  motion: BankbookMotion
  replay: number
  stageStyle: CSSProperties
  tuner: ReactNode
} {
  const [motion, setMotion] = useState<BankbookMotion>(BANKBOOK_MOTION)
  const [replay, setReplay] = useState(0)
  const stageStyle = { '--credits-card-delay': `${motion.timeline.cardMs}ms` } as CSSProperties
  const tuner = BankbookTuner ? (
    <Suspense fallback={null}>
      <BankbookTuner
        motion={motion}
        onChange={(next) => setMotion(next)}
        onReplay={() => setReplay((value) => value + 1)}
        onReset={() => {
          setMotion(BANKBOOK_MOTION)
          setReplay((value) => value + 1)
        }}
      />
    </Suspense>
  ) : null
  return { motion, replay, stageStyle, tuner }
}
