import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { mateColorStyle } from '@/features/mates/capsule-jar/capsule-jar-theme'
import { episodeLabel, worldHue, worldName, type MateWorld } from '@/features/mates/mate-worlds'
import { WORLD_SELECT_COPY } from '@/features/mates/world-select'
import { cn } from '@/shared/lib/cn'
import { Icon } from '@/shared/ui/Icon'
import '@/styles/pixel-font.css'
import './world-select.css'

/** The panel's fade and move, open and close (ms; world-select.css runs the same length). */
const PANEL_MS = 150
/** The least room kept between the panel and the window's edge (px). */
const EDGE = 12

/**
 * The world's picture, small: its background (50 `background.imageUrl`), or the quiet gradient of its episode (the same
 * placeholder as the world cards) when it has none or it fails. A locked one is dimmed and blurred under a lock.
 */
function WorldPickThumb({ world, episode, className }: { world: MateWorld | undefined; episode: number; className: string }) {
  const [failed, setFailed] = useState<string | null>(null)
  const url = world?.backgroundUrl && failed !== world.backgroundUrl ? world.backgroundUrl : undefined
  return (
    <span className={className} aria-hidden="true" style={{ '--world-hue': worldHue(episode) } as CSSProperties}>
      {url && <img src={url} alt="" decoding="async" draggable={false} onError={() => setFailed(url)} />}
      {world && !world.unlocked && <span className="world-pick-lock"><Icon name="lock" size={14} /></span>}
    </span>
  )
}

/**
 * The world the connect button connects in (내 메이트 · 메이트 상세, 2026-12-03 — the one way to choose): the button
 * beside it shows the world with its picture (「EP.03 / 주말 오후의 카페」), and opens a panel of small world cards.
 * - A world the server takes now (`choosable`: 50 `selectable` or its `current`) is a choice: its picture, 「EP.0N」 (the
 *   pixel font) and its place, and what she wears there (50 `outfit.name`; else her line there) — the picture shows the
 *   place, the line says the other thing that world fixes. The one chosen stands out in the mate's colour with
 *   「선택됨」. Choosing only changes the choice: the connection starts with the connect button.
 * - A locked one stays in the list (dimmed, blurred, a lock, 「4단계에 열려요」) but takes no focus or choice. An open one
 *   the server does not take is left out.
 * - The panel opens above the button (below when there is no room), at most about 400px wide and kept inside the
 *   window, with a short fade and move (none under reduced motion).
 *
 * A menu of radio items (WAI-ARIA menu button): ↑ ↓ Home End move among the choices, Enter / Space choose, Escape closes
 * back to the button, Tab or a click outside closes it.
 */
export function WorldSelectPicker({ worlds, choosable, chosen, onChoose, disabled = false, mateId, mateName }: {
  worlds: readonly MateWorld[]
  /** The episodes the server takes now (world-select.ts `choosableWorlds`). */
  choosable: readonly number[]
  chosen: number
  onChoose: (episode: number) => void
  disabled?: boolean
  /** The mate: the chosen card is marked in her colour (mateColorStyle); without it, the accent. */
  mateId?: string
  mateName?: string
}) {
  const id = useId()
  /** `closing`: still on screen for the closing fade. */
  const [state, setState] = useState<'closed' | 'open' | 'closing'>('closed')
  const [side, setSide] = useState<'top' | 'bottom'>('top')
  const open = state === 'open'
  const toggle = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLUListElement>(null)
  const current = worlds.find(world => world.episode === chosen)
  const label = current ? `${episodeLabel(current.episode)} ${worldName(current)}` : episodeLabel(chosen)
  const shown = worlds.filter(world => !world.unlocked || choosable.includes(world.episode))

  const close = (refocus: boolean) => {
    setState(value => (value === 'open' ? 'closing' : value))
    if (refocus) toggle.current?.focus()
  }
  // The closing fade, then gone.
  useEffect(() => {
    if (state !== 'closing') return
    const timer = window.setTimeout(() => setState('closed'), PANEL_MS)
    return () => window.clearTimeout(timer)
  }, [state])

  // Opened: placed before it paints — above, else below; lined up with the row's edge on the side it sits (a row on the
  // left of the window: its left edge; on the right: its right edge); kept inside the window sideways.
  useLayoutEffect(() => {
    const node = panel.current
    if (!open || !node) return
    node.style.removeProperty('--pick-shift')
    const row = node.offsetParent?.getBoundingClientRect()
    node.dataset.align = row && row.left + row.width / 2 > window.innerWidth / 2 ? 'end' : 'start'
    const rect = node.getBoundingClientRect()
    const toggleRect = toggle.current?.getBoundingClientRect()
    if (side === 'top' && rect.top < EDGE && toggleRect && window.innerHeight - toggleRect.bottom > rect.height + EDGE) setSide('bottom')
    const shift = rect.left < EDGE ? EDGE - rect.left : rect.right > window.innerWidth - EDGE ? window.innerWidth - EDGE - rect.right : 0
    if (shift) node.style.setProperty('--pick-shift', `${Math.round(shift)}px`)
  }, [open, side])
  // Then the chosen card has focus; a press outside closes it.
  useEffect(() => {
    if (!open) return
    menu.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus({ preventScroll: true })
    const outside = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (target && !panel.current?.contains(target) && !toggle.current?.contains(target)) setState('closing')
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  const openPanel = () => { setSide('top'); setState('open') }
  /** The cards that take focus: the choices, not the locked ones. */
  const items = () => [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]:not([aria-disabled="true"])') ?? [])]
  const onMenuKey = (event: KeyboardEvent<HTMLUListElement>) => {
    const list = items()
    const at = list.indexOf(document.activeElement as HTMLElement)
    const move = (index: number) => { event.preventDefault(); list[(index + list.length) % list.length]?.focus() }
    if (event.key === 'ArrowDown') move(at + 1)
    else if (event.key === 'ArrowUp') move(at - 1)
    else if (event.key === 'Home') move(0)
    else if (event.key === 'End') move(list.length - 1)
    else if (event.key === 'Escape') { event.preventDefault(); close(true) }
    else if (event.key === 'Tab') close(false)
  }

  return (
    <div className="world-pick" data-open={open || undefined} style={mateId ? (mateColorStyle(mateId, mateName) as CSSProperties) : undefined}>
      <button
        ref={toggle}
        type="button"
        className="world-pick-toggle"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? `${id}-menu` : undefined}
        aria-label={WORLD_SELECT_COPY.pickerLabel(label)}
        title={label}
        disabled={disabled}
        onClick={() => (open ? close(false) : openPanel())}
        onKeyDown={event => { if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); openPanel() } }}
      >
        <WorldPickThumb world={current} episode={chosen} className="world-pick-toggle-thumb" />
        <span className="world-pick-toggle-text">
          <span className="world-episode">{episodeLabel(chosen)}</span>
          {current && !current.placeholder && <span className="world-pick-toggle-place">{worldName(current)}</span>}
        </span>
        <Icon name="chevronsVertical" size={14} />
      </button>
      {state !== 'closed' && (
        <div ref={panel} className="world-pick-panel" data-side={side} data-state={state}>
          <p className="world-pick-panel-head" aria-hidden="true">{WORLD_SELECT_COPY.choose}</p>
          <ul ref={menu} id={`${id}-menu`} className="world-pick-menu" role="menu" aria-label={WORLD_SELECT_COPY.choose} onKeyDown={onMenuKey}>
            {shown.map(world => {
              const locked = !world.unlocked
              const checked = world.episode === chosen
              const line = locked ? WORLD_SELECT_COPY.locked(world.unlockStage) : world.outfit ?? (world.sampleLine ? `「${world.sampleLine}」` : '')
              return (
                <li key={world.episode} role="none">
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={checked}
                    aria-disabled={locked || undefined}
                    tabIndex={-1}
                    className={cn('world-pick-item', locked && 'world-pick-item--locked')}
                    data-checked={checked || undefined}
                    onClick={() => {
                      if (locked) return
                      onChoose(world.episode)
                      close(true)
                    }}
                  >
                    <WorldPickThumb world={world} episode={world.episode} className="world-pick-item-thumb" />
                    <span className="world-pick-item-text">
                      <span className="world-pick-item-name">
                        <span className="world-episode">{episodeLabel(world.episode)}</span>
                        {!world.placeholder && <span className="world-pick-item-place">{worldName(world)}</span>}
                      </span>
                      {line && <span className={cn('world-pick-item-line', locked && 'world-pick-item-line--locked')}>{locked && <Icon name="lock" size={12} />}{line}</span>}
                    </span>
                    {checked && <span className="world-pick-item-badge">{WORLD_SELECT_COPY.selected}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
