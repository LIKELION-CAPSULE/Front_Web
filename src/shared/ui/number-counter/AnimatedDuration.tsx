import { NumberCounter } from './NumberCounter'

/** Keep `duration`'s units (hours, minutes and seconds, a unit of 0 left out) and `measuredDuration`'s rounding while animating digits. */
export function AnimatedDuration({ seconds, measured = false }: { seconds: number; measured?: boolean }) {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0
  if (measured && safe < 60) return <><NumberCounter value={Math.round(safe * 10) / 10} format={{ maximumFractionDigits: 1 }} />초</>
  const total = Math.floor(safe)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor(total / 60) % 60
  const rest = total % 60
  // Nothing at all reads 「0분」, as `duration` does.
  if (total === 0) return <><NumberCounter value={0} />분</>
  return (
    <>
      {hours > 0 && <><NumberCounter value={hours} />시간</>}
      {minutes > 0 && <>{hours > 0 && ' '}<NumberCounter value={minutes} />분</>}
      {rest > 0 && <>{hours > 0 || minutes > 0 ? ' ' : null}<NumberCounter value={rest} />초</>}
    </>
  )
}
