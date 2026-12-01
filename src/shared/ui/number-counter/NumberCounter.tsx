// Adapted from Tween UI Number Counter. Copyright (c) 2026 StaticMania, MIT.
// Official source and license: ./upstream.json and ./LICENSE.txt.
import { useEffect, useRef, useState, type ComponentPropsWithoutRef } from 'react'
import NumberFlow, { continuous, type Format } from '@number-flow/react'
import { cn } from '@/shared/lib/cn'
import { useReducedMotion } from '@/shared/lib/use-reduced-motion'
import './number-counter.css'

type NumberCounterProps = ComponentPropsWithoutRef<'span'> & {
  value: number
  delay?: number
  duration?: number
  instant?: boolean
  format?: Format
}

export function NumberCounter({ value, delay = 0, duration = 1.8, instant = false, format, className, ...props }: NumberCounterProps) {
  const rootRef = useRef<HTMLSpanElement>(null)
  const played = useRef(false)
  const [displayValue, setDisplayValue] = useState(0)
  const [settledTarget, setSettledTarget] = useState<number | null>(null)
  const reduced = useReducedMotion()
  const target = Number.isFinite(value) ? value : 0
  const isSettled = reduced || target === 0 || (displayValue === target && settledTarget === target)
  const numberFormat = { useGrouping: true, ...format }
  const formatter = new Intl.NumberFormat('ko-KR', numberFormat)
  const parts = formatter.formatToParts(target)
  const finalText = parts.map(part => part.value).join('')
  // Give 0 the final number's columns before playing: 000 → 595, 00.0 → 44.6.
  const integerDigits = parts.filter(part => part.type === 'integer').reduce((sum, part) => sum + part.value.length, 0)
  const fractionDigits = parts.find(part => part.type === 'fraction')?.value.length ?? 0
  const reelFormat = { ...numberFormat, minimumIntegerDigits: Math.min(21, Math.max(1, integerDigits)), minimumFractionDigits: fractionDigits }

  useEffect(() => {
    const root = rootRef.current
    if (!root || reduced) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const play = () => {
      played.current = true
      timer = window.setTimeout(() => setDisplayValue(target), Math.max(0, delay) * 1000)
    }
    if (instant || played.current || typeof IntersectionObserver === 'undefined') {
      play()
      return () => clearTimeout(timer)
    }
    const scroller = root.closest<HTMLElement>('[data-counter-scroller]') ?? null
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some(entry => entry.isIntersecting)) {
          observer.disconnect()
          if (!played.current) play()
        }
      },
      { root: scroller, threshold: 0.01 },
    )
    observer.observe(root)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [target, delay, instant, reduced])

  const durationMs = reduced ? 0 : Math.max(0, duration) * 1000
  return (
    <span ref={rootRef} data-counter-trigger data-counter-settled={isSettled ? 'true' : undefined} className={cn('number-counter', className)} {...props}>
      <span className="sr-only">{finalText}</span>
      <span className="number-counter-reserve" aria-hidden="true">{finalText}</span>
      <NumberFlow
        aria-hidden="true"
        value={reduced ? target : displayValue}
        locales="ko-KR"
        format={reelFormat}
        trend={1}
        plugins={[continuous]}
        animated={!reduced}
        transformTiming={{ duration: durationMs, easing: 'ease-out' }}
        spinTiming={{ duration: durationMs, easing: 'ease-out' }}
        opacityTiming={{ duration: reduced ? 0 : Math.max(250, duration * 450), easing: 'ease-out' }}
        onAnimationsFinish={() => setSettledTarget(target)}
      />
    </span>
  )
}
