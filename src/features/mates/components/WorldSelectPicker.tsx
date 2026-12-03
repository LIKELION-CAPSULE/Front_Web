import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { episodeLabel, worldName, type MateWorld } from '@/features/mates/mate-worlds'
import { WORLD_SELECT_COPY } from '@/features/mates/world-select'
import { cn } from '@/shared/lib/cn'
import { Icon } from '@/shared/ui/Icon'
import '@/styles/pixel-font.css'
import './world-select.css'

/**
 * The world the connect button connects in (내 메이트, 2026-12-03): 「세계관 · EP.03 주말 오후의 카페 ▾」 beside it, a menu
 * of the worlds when pressed. A world the server takes now (`choosable`: 50 `selectable` or its `current`) is a choice
 * (the connect button then connects there, 51 before 16); a locked one stays in the list, not choosable, with what opens
 * it (「4단계에 열려요」); an open one the server does not take is left out. Choosing only changes the choice: the
 * connection starts with the connect button beside it. The one way to choose (내 메이트 · 메이트 상세, 2026-12-03).
 *
 * A menu of radio items (WAI-ARIA menu button): ↑ ↓ Home End move, Enter / Space choose, Escape closes back to the button,
 * Tab or a click outside closes it.
 */
export function WorldSelectPicker({ worlds, choosable, chosen, onChoose, disabled = false }: {
  worlds: readonly MateWorld[]
  /** The episodes the server takes now (world-select.ts `choosableWorlds`). */
  choosable: readonly number[]
  chosen: number
  onChoose: (episode: number) => void
  disabled?: boolean
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLUListElement>(null)
  const current = worlds.find(world => world.episode === chosen)
  const label = current ? `${episodeLabel(current.episode)} ${worldName(current)}` : episodeLabel(chosen)

  // Opened: the chosen world has focus. A press outside closes it.
  useEffect(() => {
    if (!open) return
    menu.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus()
    const outside = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (target && !menu.current?.contains(target) && !toggle.current?.contains(target)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  const close = (refocus: boolean) => {
    setOpen(false)
    if (refocus) toggle.current?.focus()
  }
  const items = () => [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])]
  const onMenuKey = (event: KeyboardEvent<HTMLUListElement>) => {
    const list = items()
    const at = list.indexOf(document.activeElement as HTMLElement)
    const move = (index: number) => { event.preventDefault(); list[(index + list.length) % list.length]?.focus() }
    if (event.key === 'ArrowDown') move(at + 1)
    else if (event.key === 'ArrowUp') move(at - 1)
    else if (event.key === 'Home') move(0)
    else if (event.key === 'End') move(list.length - 1)
    else if (event.key === 'Escape') { event.preventDefault(); close(true) }
    else if (event.key === 'Tab') setOpen(false)
  }

  return (
    <div className="world-pick" data-open={open || undefined}>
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
        onClick={() => setOpen(value => !value)}
        onKeyDown={event => { if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); setOpen(true) } }}
      >
        <span className="world-pick-toggle-text">
          <span className="world-pick-toggle-caption">세계관</span>
          <span className="world-pick-toggle-label">
            <span className="world-episode">{episodeLabel(chosen)}</span>
            {current && !current.placeholder && <> {worldName(current)}</>}
          </span>
        </span>
        <Icon name="chevronsVertical" size={14} />
      </button>
      {open && (
        <ul ref={menu} id={`${id}-menu`} className="world-pick-menu" role="menu" aria-label={WORLD_SELECT_COPY.choose} onKeyDown={onMenuKey}>
          {worlds.filter(world => !world.unlocked || choosable.includes(world.episode)).map(world => {
            const locked = !world.unlocked
            const checked = world.episode === chosen
            return (
              <li key={world.episode} role="none">
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={checked}
                  aria-disabled={locked || undefined}
                  tabIndex={-1}
                  className={cn('world-pick-item', locked && 'world-pick-item--locked')}
                  onClick={() => {
                    if (locked) return
                    onChoose(world.episode)
                    close(true)
                  }}
                >
                  <span className="world-pick-item-mark" aria-hidden="true">
                    {locked ? <Icon name="lock" size={13} /> : checked ? <Icon name="check" size={14} /> : null}
                  </span>
                  <span className="world-pick-item-text">
                    <span className="world-pick-item-name">
                      <span className="world-episode">{episodeLabel(world.episode)}</span>
                      {!world.placeholder && <> · {worldName(world)}</>}
                    </span>
                    {locked && <span className="world-pick-item-lock">{WORLD_SELECT_COPY.locked(world.unlockStage)}</span>}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
