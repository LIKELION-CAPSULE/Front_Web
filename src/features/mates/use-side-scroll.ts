import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject } from 'react'
import { appZoom } from '@/shared/lib/app-zoom'

/** Where a row is scrolled: more to see before (left) / after (right) — the edge on that side fades. */
export type SideScrollEdges = { before: boolean; after: boolean }

function edgesOf(node: HTMLElement): SideScrollEdges {
  const max = node.scrollWidth - node.clientWidth
  return { before: node.scrollLeft > 1, after: node.scrollLeft < max - 1 }
}

/**
 * A sideways row of cards (MateWorldStrip on 메이트 상세, the 친밀도 로드맵 on 내 메이트): which edges have more beyond them
 * (`data-fade-before` / `data-fade-after`, mate-world.css fades them), a vertical wheel over the row scrolls it sideways
 * while it can still move that way (at either end the page scrolls as usual; line / page units normalized, pixel
 * deltas ÷ the wide-window zoom like the browser's own scrolling), a mouse drag scrolls it 1:1 on screen and drops the
 * click that ends it, and ← → move the focus between the cards (`:scope > li > button`).
 * Spread `props` on the row (a `<ul>`); `refresh` re-measures (e.g. the number of cards changed).
 */
export function useSideScroll(list: RefObject<HTMLUListElement | null>, refresh: unknown = null) {
  const [edges, setEdges] = useState<SideScrollEdges>({ before: false, after: false })
  /** A mouse drag in progress: where it started; `moved` once it went far enough to be a drag (the click is then dropped). */
  const drag = useRef<{ id: number; x: number; left: number; moved: boolean } | null>(null)

  useEffect(() => {
    const node = list.current
    if (!node) return
    const update = () => setEdges((previous) => {
      const next = edgesOf(node)
      return previous.before === next.before && previous.after === next.after ? previous : next
    })
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
      const max = node.scrollWidth - node.clientWidth
      if ((event.deltaY < 0 && node.scrollLeft <= 0) || (event.deltaY > 0 && node.scrollLeft >= max - 1)) return
      event.preventDefault()
      // Normalize line/page units; pixel deltas should match native scrolling under CSS zoom.
      const delta = event.deltaMode === 1 ? event.deltaY * 16
        : event.deltaMode === 2 ? event.deltaY * node.clientWidth
          : event.deltaY / appZoom()
      node.scrollLeft += delta
    }
    update()
    node.addEventListener('scroll', update, { passive: true })
    node.addEventListener('wheel', wheel, { passive: false })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    observer?.observe(node)
    return () => {
      node.removeEventListener('scroll', update)
      node.removeEventListener('wheel', wheel)
      observer?.disconnect()
    }
  }, [list, refresh])

  const onPointerDown = (event: PointerEvent<HTMLUListElement>) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return
    drag.current = { id: event.pointerId, x: event.clientX, left: event.currentTarget.scrollLeft, moved: false }
  }
  const onPointerMove = (event: PointerEvent<HTMLUListElement>) => {
    const current = drag.current
    if (!current || current.id !== event.pointerId) return
    const dx = event.clientX - current.x
    if (!current.moved && Math.abs(dx) < 5) return
    if (!current.moved) {
      current.moved = true
      event.currentTarget.setPointerCapture?.(event.pointerId)
      event.currentTarget.dataset.dragging = 'true'
    }
    // The row follows the pointer 1:1 on screen (scrollLeft is in CSS px: ÷ the wide-window zoom, app-zoom.ts).
    event.currentTarget.scrollLeft = current.left - dx / appZoom()
  }
  const endDrag = (event: PointerEvent<HTMLUListElement>) => {
    if (drag.current?.id !== event.pointerId) return
    delete event.currentTarget.dataset.dragging
    // A drag that moved keeps its flag until the click that follows it has been dropped (onClickCapture).
    if (!drag.current.moved) drag.current = null
  }
  const onClickCapture = (event: MouseEvent<HTMLUListElement>) => {
    if (!drag.current?.moved) return
    drag.current = null
    event.preventDefault()
    event.stopPropagation()
  }
  const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    const tiles = [...event.currentTarget.querySelectorAll<HTMLElement>(':scope > li > button')]
    const at = tiles.findIndex((tile) => tile === document.activeElement)
    if (at < 0) return
    const next = tiles[at + (event.key === 'ArrowRight' ? 1 : -1)]
    if (!next) return
    event.preventDefault()
    next.focus()
    next.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  return {
    edges,
    props: {
      'data-fade-before': edges.before || undefined,
      'data-fade-after': edges.after || undefined,
      onPointerDown,
      onPointerMove,
      onPointerUp: endDrag,
      onPointerCancel: endDrag,
      onClickCapture,
      onKeyDown,
    },
  }
}
