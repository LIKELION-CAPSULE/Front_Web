import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { recordPeriods, type RecordPeriod } from '@/features/reports/record-period'

/**
 * 내 기록's 주 · 월 · 년: a group of toggle buttons (as the shared Tabs, not ARIA tabs without panels) whose selection
 * pill slides to the chosen one (user request 2026-11-29): one pill under the buttons, moved by `transform` and sized
 * to the chosen button (records-window.css; at once under reduced motion). Until it is measured, and without layout
 * (tests), the chosen button keeps its own fill.
 */
export function RecordsPeriodTabs({ period, onSelect }: { period: RecordPeriod; onSelect: (period: RecordPeriod) => void }) {
  const group = useRef<HTMLDivElement>(null)
  const [pill, setPill] = useState<{ x: number; width: number } | null>(null)
  // The first measure places the pill without sliding; later ones slide.
  const [placed, setPlaced] = useState(false)

  useLayoutEffect(() => {
    const node = group.current
    if (!node) return
    const measure = () => {
      const active = node.querySelector<HTMLElement>(`[data-period-tab="${period}"]`)
      if (!active || !active.offsetWidth) return
      setPill((current) => (current && current.x === active.offsetLeft && current.width === active.offsetWidth ? current : { x: active.offsetLeft, width: active.offsetWidth }))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [period])

  useLayoutEffect(() => {
    if (!pill || placed) return
    const frame = requestAnimationFrame(() => setPlaced(true))
    return () => cancelAnimationFrame(frame)
  }, [pill, placed])

  return (
    <div ref={group} className="records-period-tabs" role="group" aria-label="기록 기간" data-tour="records-periods" data-pill={pill ? (placed ? 'slide' : 'place') : undefined}>
      {pill && <span className="records-period-pill" aria-hidden="true" style={{ '--pill-x': `${pill.x}px`, '--pill-w': `${pill.width}px` } as CSSProperties} />}
      {recordPeriods.map((item) => (
        <button
          key={item.id}
          type="button"
          className="records-period-tab"
          aria-pressed={period === item.id}
          data-period-tab={item.id}
          onClick={() => (item.id === period ? undefined : onSelect(item.id))}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}
