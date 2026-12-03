import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { roadmapCardLine, takeStageUp, type AffinityRoadmap as Roadmap, type RoadmapStage } from '@/features/mates/affinity-roadmap'
import { affinityPercent } from '@/features/mates/affinity-progress'
import { preloadWorldImage, worldImageReady } from '@/features/mates/world-image-cache'
import { useSideScroll } from '@/features/mates/use-side-scroll'
import { episodeLabel, mateWorldsForStage, WORLD_COPY, worldHue, worldLabel, type MateWorld } from '@/features/mates/mate-worlds'
import { WORLD_SELECT_COPY } from '@/features/mates/world-select'
import { Button } from '@/shared/ui/Button'
import { useReducedMotion } from '@/shared/lib/use-reduced-motion'
import { cn } from '@/shared/lib/cn'
import { Icon } from '@/shared/ui/Icon'
import { BlockLabel } from './BlockLabel'
import { warmWorldScene } from '@/features/mates/warm-world-scene'
import { MateWorldDialog, MateWorldLockedDialog, WorldLabelText } from './MateWorldTile'
import './affinity-roadmap.css'
import './world-select.css'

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
 * The picture a card shows: `url` once it is decoded (world-image-cache.ts). While the next one is on its way — the
 * mate just changed — the card keeps the picture it had (never an empty gradient that fills in later), and the new one
 * replaces it the moment it is ready. `failed` is the url that could not load (the placeholder then).
 */
function useHeldPicture(url: string | undefined): { picture: string | null; fail: (url: string) => void } {
  const [held, setHeld] = useState<string | null>(() => (worldImageReady(url) ? url! : null))
  const [failed, setFailed] = useState<string | null>(null)
  useEffect(() => {
    if (!url) return
    let live = true
    void preloadWorldImage(url).then((ok) => {
      if (!live) return
      if (ok) setHeld(url)
      else setFailed(url)
    })
    return () => { live = false }
  }, [url])
  // No picture sent (or it failed): the placeholder at once. A new one still loading: the held one stays.
  const picture = !url || failed === url ? null : worldImageReady(url) ? url : held
  return { picture, fail: setFailed }
}

/**
 * The world's picture on a card, or — no picture (50 sent no `background.imageUrl`) or it failed to load (2026-11-29
 * production showed only the gradient) — a placeholder that names the place (a faint picture icon and 「교실」) instead
 * of an empty gradient. A locked one keeps its lock over either.
 */
function RoadmapThumb({ world, stage, locked }: { world: MateWorld | null; stage: number; locked: boolean }) {
  const { picture, fail } = useHeldPicture(world?.backgroundUrl)
  // The place (「교실」); the card's text below already names the world.
  const place = world && !world.placeholder ? world.place : null
  return (
    <span className="affinity-roadmap-thumb" aria-hidden="true" style={{ '--world-hue': worldHue(stage) } as CSSProperties}>
      {picture ? (
        <img src={picture} alt="" decoding="async" draggable={false} onError={() => fail(picture)} />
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
 * A card (a button) opens its world at once (2026-11-29 user request; no detail panel in between): an open one the
 * world's window (MateWorldDialog, as 메이트 상세's 「세계관 자세히 보기」), a locked one what opens it
 * (MateWorldLockedDialog, as 메이트 상세). A stage without a world (the worlds feature off) opens its 「준비 중」
 * placeholder. The window closed, focus goes back to the card.
 *
 * A stage-up since this browser last showed the mate plays once (the new stages' marks pop, the road fills on to the
 * new stage, the new worlds come out of their blur, a line says so); under reduced motion only the line.
 */
export function AffinityRoadmap({ roadmap, mateName, mateId, userId, formatDuration, className, tour, connectWorld }: {
  roadmap: Roadmap
  mateName: string
  mateId: string
  /** With the mate, who has seen which stage in this browser (null: never remembered, never plays). */
  userId?: string | number | null
  formatDuration: (seconds: number) => string
  className?: string
  tour?: string
  /**
   * 세계관 선택 (내 메이트, 2026-12-03): each world the server takes now (`canConnect`) gets 「이 세계관으로 연결」 on its
   * card and in its window, which connects in that world (`onConnect`); the other open worlds are a preview only. Absent:
   * the cards only preview their worlds, as before.
   */
  connectWorld?: { onConnect: (world: MateWorld) => void; canConnect: (world: MateWorld) => boolean; busy: boolean } | null
}) {
  const id = useId()
  const reduced = useReducedMotion()
  const list = useRef<HTMLUListElement>(null)
  const side = useSideScroll(list, roadmap.stages.length)
  /** The window a card opened (its world, open or locked) and the card, for focus when it closes. */
  const [detail, setDetail] = useState<{ world: MateWorld; locked: boolean } | null>(null)
  const opener = useRef<HTMLButtonElement | null>(null)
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

  // The current stage's world is the one most likely opened next: its window's pictures (background and mate) are
  // fetched once the cards' own pictures have had their turn, so the window shows both at once.
  const currentWorld = stages.find((item) => item.stage === current)?.world
  useEffect(() => {
    const timer = window.setTimeout(() => warmWorldScene(currentWorld, mateId), 800)
    return () => window.clearTimeout(timer)
  }, [currentWorld, mateId])

  // A stage with no world of its own (the worlds feature off): its 「준비 중」 placeholder, open or locked by the stage.
  const fallbackWorlds = useMemo(() => mateWorldsForStage(current), [current])
  const openStage = (item: RoadmapStage, card: HTMLButtonElement) => {
    const world = item.world ?? fallbackWorlds.find((value) => value.episode === item.stage)
    if (!world) return
    opener.current = card
    setDetail({ world, locked: !world.unlocked || item.state === 'locked' })
  }

  // The stage's own figures, for screen readers on the current card (what is left is on the card itself).
  // The percent is the one every screen shows (affinityPercent: rounded down, 100 only when the stage is complete).
  const percent = !top && progress ? affinityPercent(ratio, ratio >= 1) : null
  const figures = percent !== null && progress && progress.spanSeconds !== null && progress.doneSeconds !== null
    ? `${formatDuration(progress.doneSeconds)} / ${formatDuration(progress.spanSeconds)} · ${percent}%`
    : percent !== null ? `${percent}%` : null
  const currentName = stages.find((item) => item.stage === current)?.name ?? ''

  return (
    <section
      className={cn('affinity-roadmap', className)}
      aria-labelledby={`${id}-title`}
      data-tour={tour}
      data-celebrate={playing || undefined}
    >
      <div className="affinity-roadmap-head">
        <BlockLabel id={`${id}-title`} icon="heart">친밀도</BlockLabel>
        {/* Not shown (user decision 2026-11-29: the rail's numbered dots and the current card say it); read out. */}
        <p className="sr-only">친밀도 {current}단계 · {currentName}</p>
      </div>

      <ul ref={list} className="mate-world-strip-list affinity-roadmap-list" aria-label="친밀도 단계와 열리는 세계관" {...side.props}>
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
                    {/* The progress to the next stage, in the middle of this stretch of the road, just above it. */}
                    {percent !== null && item.stage === current && <span className="affinity-roadmap-seg-percent">{percent}%</span>}
                  </span>
                )}
              </span>
              <button
                type="button"
                className="affinity-roadmap-node"
                data-stage={item.stage}
                aria-haspopup="dialog"
                onPointerEnter={() => warmWorldScene(world, mateId)}
                onPointerDown={() => warmWorldScene(world, mateId)}
                onFocus={() => warmWorldScene(world, mateId)}
                onClick={(event) => openStage(item, event.currentTarget)}
              >
                <RoadmapThumb world={world} stage={item.stage} locked={worldLocked} />
                <span className="affinity-roadmap-card-text">
                  <span className="affinity-roadmap-card-name">{item.stage}단계 · {item.name}</span>
                  <span className="affinity-roadmap-card-ep">
                    {world && !world.placeholder ? <WorldLabelText world={world} /> : <><span className="world-episode">{episodeLabel(world?.episode ?? item.stage)}</span> · 준비 중</>}
                  </span>
                  <span className="affinity-roadmap-card-line">{roadmapCardLine(item, roadmap)}</span>
                </span>
                <span className="sr-only">
                  , {item.state === 'done' ? '달성' : item.state === 'current' ? '지금 단계' : '잠김'}
                  {item.state === 'current' && figures ? `, 이번 단계 ${figures}` : ''}
                  , {worldLocked ? WORLD_COPY.lockedOpen : WORLD_COPY.open}
                </span>
              </button>
              {connectWorld && world && world.unlocked && !world.placeholder && item.state !== 'locked' && connectWorld.canConnect(world) && (
                <button
                  type="button"
                  className="world-card-connect"
                  disabled={connectWorld.busy}
                  aria-label={`${worldLabel(world)}, ${WORLD_SELECT_COPY.connect}`}
                  onClick={() => connectWorld.onConnect(world)}
                >
                  <Icon name="phone" size={12} />{WORLD_SELECT_COPY.connect}
                </button>
              )}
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

      {detail && (detail.locked
        ? <MateWorldLockedDialog world={detail.world} stage={current} returnFocus={opener} onClose={() => setDetail(null)} />
        : <MateWorldDialog
            world={detail.world}
            mateName={mateName}
            mateId={mateId}
            returnFocus={opener}
            onClose={() => setDetail(null)}
            action={connectWorld && !detail.world.placeholder && connectWorld.canConnect(detail.world) ? (
              <Button className="w-full" loading={connectWorld.busy} onClick={() => { const world = detail.world; setDetail(null); connectWorld.onConnect(world) }}>
                <Icon name="phone" size={16} />{WORLD_SELECT_COPY.connect}
              </Button>
            ) : undefined}
          />)}
    </section>
  )
}
