import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { roadmapCardLine, roadmapCondition, takeStageUp, type AffinityRoadmap as Roadmap, type RoadmapStage } from '@/features/mates/affinity-roadmap'
import { useSideScroll } from '@/features/mates/use-side-scroll'
import { worldLabel, type MateWorld } from '@/features/mates/mate-worlds'
import { useReducedMotion } from '@/shared/lib/use-reduced-motion'
import { cn } from '@/shared/lib/cn'
import { Button } from '@/shared/ui/Button'
import { Icon } from '@/shared/ui/Icon'
import { BlockLabel } from './BlockLabel'
import { MateWorldDialog } from './MateWorldTile'
import '@/shared/ui/floating-surface.css'
import './affinity-roadmap.css'

function safeLocal(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/**
 * What each visit (account · mate · stage) found, taken once per page load: React may run the effect twice (StrictMode),
 * and the second run must see the same stage-up rather than an already-updated store.
 */
const takenStageUps = new Map<string, { from: number; to: number } | null>()

/** The stage-up of this visit (once per mate per browser): the stages reached since this browser last showed the mate. */
function useStageUp(user: string | number | null | undefined, mate: string, stage: number) {
  const key = `${user ?? ''}:${mate}:${stage}`
  const [state, setState] = useState<{ key: string; from: number; to: number } | null>(null)
  useEffect(() => {
    if (!takenStageUps.has(key)) takenStageUps.set(key, takeStageUp(safeLocal(), user, mate, stage))
    const up = takenStageUps.get(key)
    if (!up) return
    // Shown for this visit, then the note goes (the road keeps the new stage); a later visit finds nothing new.
    const shown = window.setTimeout(() => setState({ key, ...up }), 0)
    const done = window.setTimeout(() => {
      takenStageUps.set(key, null)
      setState((current) => (current?.key === key ? null : current))
    }, 6000)
    return () => { clearTimeout(shown); clearTimeout(done) }
  }, [key, user, mate, stage])
  return state && state.key === key ? state : null
}

/**
 * The world's picture on a card, or — no picture (50 sent no `background.imageUrl`) or it failed to load (2026-11-29
 * production showed only the gradient) — a placeholder that names the place (a faint picture icon and 「교실」) instead
 * of an empty gradient. A locked one keeps its lock over either.
 */
function RoadmapThumb({ world, stage, locked }: { world: MateWorld | null; stage: number; locked: boolean }) {
  const url = world?.backgroundUrl
  const [failed, setFailed] = useState<string | null>(null)
  const picture = url && failed !== url ? url : null
  // The place (「교실」); the card's text below already names the world.
  const place = world && !world.placeholder ? world.place : null
  return (
    <span className="affinity-roadmap-thumb" aria-hidden="true" style={{ '--world-hue': 250 + stage * 14 } as CSSProperties}>
      {picture ? (
        <img src={picture} alt="" decoding="async" draggable={false} onError={() => setFailed(picture)} />
      ) : (
        <span className="affinity-roadmap-thumb-empty">
          {!locked && <Icon name="image" size={18} />}
          {place && <span className="affinity-roadmap-thumb-place">{place}</span>}
        </span>
      )}
      {locked && <span className="affinity-roadmap-lock"><Icon name="lock" size={16} /></span>}
    </span>
  )
}

/** The detail's small picture; none when there is no picture or it failed to load (the text then stands alone). */
function DetailThumb({ world }: { world: MateWorld }) {
  const url = world.backgroundUrl
  const [failed, setFailed] = useState<string | null>(null)
  if (!url || failed === url) return null
  return (
    <span className="affinity-roadmap-detail-thumb" aria-hidden="true" data-locked={!world.unlocked || undefined}>
      <img src={url} alt="" loading="lazy" decoding="async" onError={() => setFailed(url)} />
    </span>
  )
}

function stageMark(item: RoadmapStage) {
  if (item.state === 'done') return <Icon name="check" size={13} />
  if (item.state === 'locked') return <Icon name="lock" size={12} />
  return <span>{item.stage}</span>
}

/**
 * 친밀도 로드맵 (내 메이트, 2026-11-29 team feedback; replaces the separate 친밀도 and 세계관 cards there): one card per
 * stage in a sideways row (as 메이트 상세's worlds: drag, wheel, ← →, the edge with more beyond it fades — use-side-scroll.ts),
 * about two at a time, the current stage brought into view. Each card: the road's mark on top (✓ reached, the stage's
 * number now, 🔒 still locked) joined to the next card's by the road (violet so far, into the current stage by its
 * progress), the stage's name, the world (EP) it opens large (blurred with a lock while locked), its name and one line
 * of what opens it (the current card: what is left to the next stage, in the accent colour). The stage's own figures
 * (「8시간 30분 / 10시간 · 85%」) are read on the current card (screen readers); the road shows the progress.
 *
 * A card (a button) opens its detail on click (Enter; Esc or a click outside closes): the stage, what opens it
 * (affinity-roadmap.ts `roadmapCondition`) and its world (「세계관 자세히 보기」 for an open one).
 *
 * A stage-up since this browser last showed the mate plays once (the new stages' marks pop, the road fills on to the
 * new stage, the new worlds come out of their blur, a line says so); under reduced motion only the line.
 */
export function AffinityRoadmap({ roadmap, mateName, mateId, userId, formatDuration, className, tour, worldTour }: {
  roadmap: Roadmap
  mateName: string
  mateId: string
  /** With the mate, who has seen which stage in this browser (null: never remembered, never plays). */
  userId?: string | number | null
  formatDuration: (seconds: number) => string
  className?: string
  tour?: string
  /** `data-tour` of the worlds' row (the service tour's world step). */
  worldTour?: string
}) {
  const id = useId()
  const reduced = useReducedMotion()
  const section = useRef<HTMLElement>(null)
  const [open, setOpen] = useState<{ stage: number; pinned: boolean } | null>(null)
  const list = useRef<HTMLUListElement>(null)
  const side = useSideScroll(list, roadmap.stages.length)
  const [detail, setDetail] = useState<MateWorld | null>(null)
  const up = useStageUp(userId, mateId, roadmap.current)
  const { stages, current, progress, top } = roadmap
  const ratio = top ? 1 : (progress?.ratio ?? 0)
  const [grown, setGrown] = useState<string | null>(null)
  const upKey = up ? `${up.from}:${up.to}` : null
  useEffect(() => {
    if (!upKey || reduced) return
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => setGrown(upKey)))
    return () => cancelAnimationFrame(frame)
  }, [upKey, reduced])
  const playing = Boolean(up && !reduced)
  // The road from each card's mark to the next: full behind the user, into the current stage by its progress. A
  // stage-up starts from the stage it came from and fills on.
  const roadFrom = playing && grown !== upKey && up ? up.from : current
  const segment = (stage: number) => (stage < roadFrom ? 1 : stage === roadFrom && !(playing && grown !== upKey) && !top ? ratio : 0)

  // The current stage's card in view when the mate (or the stage) changes: one card's edge of the stage before it shows.
  useLayoutEffect(() => {
    const node = list.current
    const card = node?.querySelector<HTMLElement>(`:scope > li:nth-child(${current})`)
    if (!node || !card) return
    node.scrollLeft = Math.max(0, card.offsetLeft - 56)
  }, [current, mateId, stages.length])

  useEffect(() => {
    if (!open?.pinned) return
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && section.current?.contains(event.target)) return
      setOpen(null)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open?.pinned])

  const shown = open ? stages.find((item) => item.stage === open.stage) ?? null : null
  // The detail opens under the card; when the window has no room for it there but has above, it opens over the card
  // instead. A pinned one (a click, a tap) is scrolled into view when it still runs off the window (a phone).
  const detailRef = useRef<HTMLDivElement>(null)
  const [above, setAbove] = useState<string | null>(null)
  const placeKey = shown ? `${shown.stage}` : null
  useLayoutEffect(() => {
    const node = detailRef.current
    const card = section.current
    if (!node || !card || !placeKey) return
    const height = node.getBoundingClientRect().height
    const box = card.getBoundingClientRect()
    const room = window.innerHeight - 8
    const fitsBelow = box.bottom + 6 + height <= room
    const fitsAbove = box.top - 6 - height >= 64
    setAbove(!fitsBelow && fitsAbove ? placeKey : null)
    if (!fitsBelow && !fitsAbove && open?.pinned) node.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [placeKey, open?.pinned])
  const detailId = `${id}-stage`
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape' && open) {
      event.stopPropagation()
      const stage = open.stage
      setOpen(null)
      section.current?.querySelector<HTMLButtonElement>(`[data-stage="${stage}"]`)?.focus()
      return
    }
  }

  // The stage's own figures, for screen readers on the current card (what is left is on the card itself).
  const figures = !top && progress && progress.spanSeconds !== null && progress.doneSeconds !== null
    ? `${formatDuration(progress.doneSeconds)} / ${formatDuration(progress.spanSeconds)} · ${Math.round(ratio * 100)}%`
    : !top && progress ? `${Math.round(ratio * 100)}%` : null
  const currentName = stages.find((item) => item.stage === current)?.name ?? ''

  return (
    <section
      ref={section}
      className={cn('affinity-roadmap', className)}
      aria-labelledby={`${id}-title`}
      data-tour={tour}
      data-celebrate={playing || undefined}
      data-open={shown ? true : undefined}
      onKeyDown={onKeyDown}
    >
      <div className="affinity-roadmap-head">
        <BlockLabel id={`${id}-title`} icon="heart">친밀도</BlockLabel>
        {/* Not shown (user decision 2026-11-29: the rail's numbered dots and the current card say it); read out. */}
        <p className="sr-only">친밀도 {current}단계 · {currentName}</p>
      </div>

      <ul ref={list} className="mate-world-strip-list affinity-roadmap-list" aria-label="친밀도 단계와 열리는 세계관" data-tour={worldTour} {...side.props}>
        {stages.map((item) => {
          const fresh = playing && up && item.stage > up.from && item.stage <= up.to
          const world = item.world
          const worldLocked = Boolean(world && !world.unlocked) || item.state === 'locked'
          return (
            <li key={item.stage} data-state={item.state} data-new={fresh || undefined} data-world-locked={worldLocked || undefined}>
              <span className="affinity-roadmap-rail" aria-hidden="true">
                <span className="affinity-roadmap-dot">{stageMark(item)}</span>
                {item.stage < stages.length && (
                  <span className="affinity-roadmap-seg">
                    <span className="affinity-roadmap-seg-fill" style={{ '--fill': segment(item.stage) } as CSSProperties} />
                  </span>
                )}
              </span>
              <button
                type="button"
                className="affinity-roadmap-node"
                data-stage={item.stage}
                aria-expanded={open?.stage === item.stage}
                aria-controls={open?.stage === item.stage ? detailId : undefined}
                onClick={() => setOpen((value) => (value?.stage === item.stage ? null : { stage: item.stage, pinned: true }))}
              >
                <RoadmapThumb world={world} stage={item.stage} locked={worldLocked} />
                <span className="affinity-roadmap-card-text">
                  <span className="affinity-roadmap-card-name">{item.stage}단계 · {item.name}</span>
                  <span className="affinity-roadmap-card-ep">
                    {world && !world.placeholder ? worldLabel(world) : `EP.${String(world?.episode ?? item.stage).padStart(2, '0')} · 준비 중`}
                  </span>
                  <span className="affinity-roadmap-card-line">{roadmapCardLine(item, roadmap, formatDuration)}</span>
                </span>
                <span className="sr-only">
                  , {item.state === 'done' ? '달성' : item.state === 'current' ? '지금 단계' : '잠김'}
                  {item.state === 'current' && figures ? `, 이번 단계 ${figures}` : ''}
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      <p className="sr-only" role="status" aria-live="polite">{up ? `새 단계에 올랐어요. ${current}단계 ${currentName}` : ''}</p>
      {up && (
        <p className="affinity-roadmap-up" aria-hidden="true">
          <Icon name="sparkle" size={13} />새 단계에 올랐어요 · {current}단계 {currentName}
        </p>
      )}

      {shown && (
        <div
          ref={detailRef}
          id={detailId}
          className="affinity-roadmap-detail floating-surface"
          role="group"
          aria-label={`${shown.stage}단계 ${shown.name}`}
          data-state={shown.state}
          data-place={above === `${shown.stage}` ? 'above' : undefined}
        >
          <p className="affinity-roadmap-detail-title">
            <span className="affinity-roadmap-detail-mark" aria-hidden="true">{stageMark(shown)}</span>
            {shown.stage}단계 · {shown.name}
          </p>
          <p className="affinity-roadmap-detail-condition">{roadmapCondition(shown, roadmap, formatDuration)}</p>
          {shown.world && !shown.world.placeholder ? (
            <div className="affinity-roadmap-detail-world">
              <DetailThumb key={shown.world.id} world={shown.world} />
              <span className="affinity-roadmap-detail-text">
                <span className="affinity-roadmap-detail-ep">{worldLabel(shown.world)}</span>
                {/* A locked world: its label alone (the title and the condition above already say it opens here). */}
                {shown.world.unlocked && (
                  <span className="affinity-roadmap-detail-line">
                    {shown.world.sampleLine ? `「${shown.world.sampleLine}」` : shown.world.summary ?? ''}
                  </span>
                )}
              </span>
            </div>
          ) : (
            <p className="affinity-roadmap-detail-line">이 단계에서 새 세계관이 열려요 (준비 중)</p>
          )}
          {shown.world?.unlocked && !shown.world.placeholder && (
            <Button size="sm" variant="secondary" className="affinity-roadmap-detail-open" onClick={() => setDetail(shown.world)}>
              세계관 자세히 보기
            </Button>
          )}
        </div>
      )}

      {detail && <MateWorldDialog world={detail} mateName={mateName} onClose={() => setDetail(null)} />}
    </section>
  )
}
