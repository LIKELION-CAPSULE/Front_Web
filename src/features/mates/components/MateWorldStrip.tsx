import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { WORLD_COPY, worldCount, type MateWorld } from '@/features/mates/mate-worlds'
import { cn } from '@/shared/lib/cn'
import { appZoom } from '@/shared/lib/app-zoom'
import { MateWorldDialog, MateWorldLockedDialog, MateWorldTile } from './MateWorldTile'

/** Where the row is scrolled: more to see before (left) / after (right) — the edge on that side fades. */
type Edges = { before: boolean; after: boolean }

function edgesOf(node: HTMLElement): Edges {
  const max = node.scrollWidth - node.clientWidth
  return { before: node.scrollLeft > 1, after: node.scrollLeft < max - 1 }
}

/**
 * The five worlds (EP.01–05) in one sideways row (메이트 상세, 2026-11-29 user request): the place's picture, 「EP.03 ·
 * 주말 오후의 카페」 and a line of hers on each card. The row scrolls sideways — drag it (mouse), turn the wheel over it,
 * or move with ← → between the cards (each is a button: Tab reaches them too) — and the edge with more beyond it
 * fades. An open world opens its detail (MateWorldDialog), a locked one (its picture blurred, a lock) what opens it
 * (MateWorldLockedDialog). A mate not met yet shows all five locked with the level that opens each.
 * Use: the worlds from `mateWorldsForStage` / `useMateWorlds` (use-mate-worlds.ts), `<MateWorldStrip worlds={worlds} mateName={name} />`.
 */
export function MateWorldStrip({ worlds, mateName, className, tour }: {
  worlds: readonly MateWorld[]
  mateName: string
  className?: string
  /** `data-tour` anchor (the service tour). */
  tour?: string
}) {
  const [detail, setDetail] = useState<MateWorld | null>(null)
  const [locked, setLocked] = useState<MateWorld | null>(null)
  const [edges, setEdges] = useState<Edges>({ before: false, after: false })
  const list = useRef<HTMLUListElement>(null)
  /** A mouse drag in progress: where it started; `moved` once it went far enough to be a drag (the click is then dropped). */
  const drag = useRef<{ id: number; x: number; left: number; moved: boolean } | null>(null)
  const { unlocked, total } = worldCount(worlds)
  const stage = Math.max(1, ...worlds.filter((world) => world.unlocked).map((world) => world.unlockStage))

  // The faded edges follow the scroll and the row's size; a vertical wheel over the row scrolls it sideways while it
  // can still move that way (at either end the page scrolls as usual).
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
  }, [worlds.length])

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

  return (
    <section className={cn('mate-world-strip', className)} aria-labelledby="mate-world-strip-title" data-tour={tour}>
      <p className="mate-world-strip-head">
        <span id="mate-world-strip-title">{WORLD_COPY.title}</span>
        <span className="mate-world-strip-count">
          {unlocked} / {total}
          <span className="sr-only">개 열림</span>
        </span>
      </p>
      <ul
        ref={list}
        className="mate-world-strip-list"
        data-fade-before={edges.before || undefined}
        data-fade-after={edges.after || undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClickCapture={(event) => {
          if (!drag.current?.moved) return
          drag.current = null
          event.preventDefault()
          event.stopPropagation()
        }}
        onKeyDown={onKeyDown}
      >
        {worlds.map((world) => (
          <li key={world.id}>
            <MateWorldTile world={world} layout="card" onOpen={setDetail} onLocked={setLocked} />
          </li>
        ))}
      </ul>
      {detail && <MateWorldDialog world={detail} mateName={mateName} onClose={() => setDetail(null)} />}
      {locked && <MateWorldLockedDialog world={locked} stage={stage} onClose={() => setLocked(null)} />}
    </section>
  )
}
