import type { CSSProperties, ReactNode, RefObject } from 'react'
import { mateArtwork } from '@/features/mates/artwork'
import { episodeLabel, WORLD_COPY, worldHue, worldLabel, worldLockedCaption, worldName, type MateWorld } from '@/features/mates/mate-worlds'
import { useWorldScene, type WorldScenePictureProps } from '@/features/mates/use-world-scene'
import { DEFAULT_WORLD_FIGURE, worldFigurePlacement } from '@/features/mates/mate-registry'
import { warmWorldScene } from '@/features/mates/warm-world-scene'
import { cn } from '@/shared/lib/cn'
import { Button } from '@/shared/ui/Button'
import { Dialog } from '@/shared/ui/Dialog'
import { Icon } from '@/shared/ui/Icon'
import { SkeletonLine } from '@/shared/ui/SkeletonLine'
import './mate-world.css'
import '@/styles/pixel-font.css'

/**
 * 「EP.01 · 도서관에서」 with its episode mark in the pixel font (docs/DESIGN_SYSTEM.md 「폰트 예외」); the text is the same
 * as `worldLabel`, so the `title` and the accessible name do not change.
 */
export function WorldLabelText({ world }: { world: Pick<MateWorld, 'episode' | 'place' | 'placeholder' | 'title'> }) {
  return (
    <>
      <span className="world-episode">{episodeLabel(world.episode)}</span>
      {!world.placeholder && ` · ${worldName(world)}`}
    </>
  )
}

/**
 * The place's background, or a soft placeholder (a quiet gradient keyed by the episode). `picture`: given by a world's
 * window, which keeps the picture invisible until the mate is ready too (the cards load it lazily on their own).
 */
function WorldBackdrop({ world, className, picture }: { world: MateWorld; className?: string; picture?: WorldScenePictureProps }) {
  return (
    <span className={cn('mate-world-backdrop', className)} style={{ '--world-hue': worldHue(world.episode) } as CSSProperties} aria-hidden="true">
      {world.backgroundUrl && (
        picture
          ? <img src={world.backgroundUrl} alt="" decoding="async" {...picture} />
          : <img src={world.backgroundUrl} alt="" loading="lazy" decoding="async" />
      )}
      {!world.unlocked && (
        <span className="mate-world-lock">
          <Icon name="lock" size={16} />
        </span>
      )}
    </span>
  )
}

/**
 * One world: the background thumbnail, 「EP.01 · 도서관에서」 (its name, or 「EP.03 · 도서관」 by its place) and, open, the sample line (locked: a lock and 「Lv.4에서
 * 열려요」 — the place stays visible so there is something to look forward to). An open world is a button that opens
 * its detail (`onOpen`); a locked one opens 「아직 해금되지 않은 세계관이에요!」 (`onLocked`), or is not interactive without it. `layout`: `row` (the affinity card) or `card` (the strip).
 * Reuse: the worlds from `useMateWorlds` (use-mate-worlds.ts), each as `<MateWorldTile world={w} layout="card"
 * onOpen={setDetail} />`, and `{detail && <MateWorldDialog world={detail} mateName={name} onClose={…} />}` (MateWorldStrip does both).
 */
export function MateWorldTile({ world, layout, mateId, onOpen, onLocked }: {
  world: MateWorld
  layout: 'row' | 'card'
  /** The mate's id: warms the same scene (with her still) the opened dialog shows. */
  mateId?: string
  onOpen?: (world: MateWorld) => void
  onLocked?: (world: MateWorld) => void
}) {
  const body = (
    <>
      <WorldBackdrop world={world} className="mate-world-thumb" />
      <span className="mate-world-text">
        <span className="mate-world-label" data-placeholder={world.placeholder || undefined} title={worldLabel(world)}><WorldLabelText world={world} /></span>
        {world.unlocked ? (
          <span className="mate-world-line">
            {world.sampleLine ? `「${world.sampleLine}」` : WORLD_COPY.placeholderLine}
          </span>
        ) : (
          <span className="mate-world-line mate-world-line--locked">{worldLockedCaption(world.unlockStage)}</span>
        )}
      </span>
    </>
  )
  const className = cn('mate-world-tile', `mate-world-tile--${layout}`, !world.unlocked && 'mate-world-tile--locked')
  if (!world.unlocked && onLocked) {
    return (
      <button type="button" className={className} data-episode={world.episode} aria-haspopup="dialog" onClick={() => onLocked(world)}>
        {body}
        <span className="sr-only">{WORLD_COPY.lockedOpen}</span>
      </button>
    )
  }
  if (!world.unlocked || !onOpen) {
    return <div className={className} data-episode={world.episode}>{body}</div>
  }
  return (
    <button
      type="button"
      className={className}
      data-episode={world.episode}
      aria-haspopup="dialog"
      onPointerEnter={() => warmWorldScene(world, mateId)}
      onFocus={() => warmWorldScene(world, mateId)}
      onClick={() => onOpen(world)}
    >
      {body}
      <span className="sr-only">{WORLD_COPY.open}</span>
    </button>
  )
}

/**
 * The card of a world still on its way (MateWorldStrip, 37 loading): the card's own box and text rows, a bar for the
 * picture, the name and the two lines of hers, so a strip of these is as tall as the real one.
 */
export function MateWorldTilePlaceholder() {
  return (
    <div className="mate-world-tile mate-world-tile--card" aria-hidden="true">
      <SkeletonLine className="mate-world-thumb mate-world-thumb-placeholder" />
      <span className="mate-world-text">
        <span className="mate-world-label"><SkeletonLine className="mate-world-placeholder-label" /></span>
        <span className="mate-world-line">
          <SkeletonLine className="mate-world-placeholder-line" />
          <SkeletonLine className="mate-world-placeholder-line mate-world-placeholder-line--short" />
        </span>
      </span>
    </div>
  )
}

/**
 * A world's detail, a preview: 「EP.01 · 도서관에서」 as its title, the background large, the outfit still (when there
 * is one), its one-line introduction, then the place, the outfit and the sample line (each when known). `action`: a
 * screen that can connect in this world (내 메이트's 「이 세계관으로 연결」, 2026-12-03, 51 before 16) puts it under
 * them; without it (메이트 상세, 연결 기록) the window is a preview only, as before.
 */
export function MateWorldDialog({ world, mateName, mateId, onClose, returnFocus, action }: {
  world: MateWorld
  mateName: string
  /**
   * The launch mate: a world with no outfit still of its own (50 `outfit.imageUrl`, 서도현's came with none) shows the mate's
   * own still in the place instead of the bare background (2026-12-01 feedback). Without it only a world's own still shows.
   */
  mateId?: string
  onClose: () => void
  /** Where focus goes when it closes (Dialog `returnFocus`; by default what had focus when it opened). */
  returnFocus?: RefObject<HTMLElement | null>
  /** Shown under the facts (e.g. 「이 세계관으로 연결」); none by default. */
  action?: ReactNode
}) {
  // The world's own outfit still; else the mate's full still (no world-specific art yet: the mate, standing in the place).
  const mateStill = world.outfitPreviewUrl ? undefined : mateId ? mateArtwork(mateId)?.full : undefined
  const outfit = Boolean(world.outfitPreviewUrl)
  const mateSrc = world.outfitPreviewUrl || (!world.placeholder ? mateStill : undefined)
  // Background and mate show together: both are mounted but invisible until both are loaded and decoded (use-world-scene.ts).
  // Per-mate placement; 채린's (the default) is written by the stylesheet itself, so only another mate sets the variables.
  const figure = worldFigurePlacement(mateId, outfit ? 'outfit' : 'still')
  const figureStyle = figure === DEFAULT_WORLD_FIGURE ? undefined
    : { '--figure-height': `${figure.height}%`, '--figure-bottom': `${figure.bottom}%`, '--figure-right': `${figure.right}%` } as CSSProperties
  const { ready, picture } = useWorldScene((world.backgroundUrl ? 1 : 0) + (mateSrc ? 1 : 0))
  return (
    <Dialog open onClose={onClose} title={worldLabel(world)} tone="celebrate" className="mate-world-dialog" returnFocus={returnFocus}>
      <div className="mate-world-scene" data-ready={ready || undefined} aria-busy={!ready || undefined}>
        <WorldBackdrop world={world} className="mate-world-scene-backdrop" picture={picture} />
        {mateSrc && (
          <img
            className="mate-world-outfit"
            style={figureStyle}
            src={mateSrc}
            alt={outfit ? `${WORLD_COPY.outfit}을 입은 ${mateName}` : mateName}
            decoding="async"
            {...picture}
          />
        )}
      </div>
      {world.placeholder ? (
        <p className="mate-world-dialog-note">{WORLD_COPY.placeholderLine}</p>
      ) : (
        <>
          {world.summary && <p className="mate-world-summary">{world.summary}</p>}
          <dl className="mate-world-facts">
            <div>
              <dt>{WORLD_COPY.place}</dt>
              <dd>{world.place}</dd>
            </div>
            {world.outfit && (
              <div>
                <dt>{WORLD_COPY.outfitWords}</dt>
                <dd>{world.outfit}</dd>
              </div>
            )}
            {world.sampleLine && (
              <div>
                <dt>{WORLD_COPY.sampleLine}</dt>
                <dd className="mate-world-quote">「{world.sampleLine}」</dd>
              </div>
            )}
          </dl>
        </>
      )}
      {action && <div className="mate-world-dialog-action">{action}</div>}
    </Dialog>
  )
}

/**
 * A locked world (2026-11-29 planning request): the lock, 「아직 해금되지 않은 세계관이에요!」, what opens it and where the
 * user is — 「현재 친밀도 1단계 → 해금 필요 친밀도 3단계」 (the first world: opened by the first connection) — and 확인.
 * `stage`: the user's affinity stage with this mate (1 until the first connection).
 */
export function MateWorldLockedDialog({ world, stage, onClose, returnFocus }: {
  world: MateWorld
  stage: number
  onClose: () => void
  /** Where focus goes when it closes (Dialog `returnFocus`). */
  returnFocus?: RefObject<HTMLElement | null>
}) {
  const first = world.unlockStage <= 1
  return (
    <Dialog open onClose={onClose} title={WORLD_COPY.lockedTitle} showHeader={false} className="mate-world-locked" returnFocus={returnFocus}>
      <div className="mate-world-locked-body">
        <span className="mate-world-locked-icon" aria-hidden="true">
          <Icon name="lock" size={30} />
        </span>
        <p className="mate-world-locked-title type-dialog-title" aria-hidden="true">{WORLD_COPY.lockedTitle}</p>
        {first && <p className="mate-world-locked-text">{WORLD_COPY.lockedFirst}</p>}
        <p className="mate-world-locked-stages">
          <span>현재 친밀도 {stage}단계</span>
          <Icon name="arrow" size={16} />
          <span className="mate-world-locked-need">{first ? '첫 연결 후 해금' : `해금 필요 친밀도 ${world.unlockStage}단계`}</span>
        </p>
        <Button className="w-full" onClick={onClose}>확인</Button>
      </div>
    </Dialog>
  )
}
