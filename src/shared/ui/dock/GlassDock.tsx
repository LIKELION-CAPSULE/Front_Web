import { Fragment, useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode, RefObject } from 'react'
import { Icon, type IconName } from '@/shared/ui/Icon'
import { cn } from '@/shared/lib/cn'
import { appZoom } from '@/shared/lib/app-zoom'
import { moreButtonAction, moreButtonControls } from './dock-more'
import { dockPanelFocusLeft, dockPanelPressKeepsFocus } from './dock-panel'
import './glass-dock.css'

export interface GlassDockItem {
  key: string
  label: string
  tooltip?: string
  icon: IconName
  pressed?: boolean
  /**
   * Shown as on (`data-active`: violet with a dot, like `pressed`) for a button that is not a toggle — e.g. 「배경」 while a
   * background is chosen; its panel button keeps `aria-expanded`, and its tooltip names the state.
   */
  active?: boolean
  expanded?: boolean
  shortcut?: string
  disabled?: boolean
  /**
   * Not available in this browser (Document PiP outside Chrome · Edge): dimmed and `aria-disabled`, with `tooltip`
   * saying why, but still focusable and pressable — `onAction` shows the same note instead of an error.
   */
  unavailable?: boolean
  busy?: boolean
  device?: boolean
  tone?: 'default' | 'danger'
  dividerBefore?: boolean
  /**
   * The item's group (e.g. 「대화」·「기기」·「화면」): a divider is drawn wherever the group changes, and the divider is
   * named after the group that follows (screen readers). Items without a group keep `dividerBefore` only.
   */
  group?: string
  secondary?: boolean
  controls?: string
  hasPopup?: 'menu' | 'dialog' | 'true'
  /**
   * A small panel that rises from this item while `expanded` (e.g. the call's 「배경」 choices). It opens over the
   * button, or over the 「…」 button when the item is folded into it. Esc, a press outside and Tab leaving it call
   * `onDismiss` (the owner turns `expanded` off); Esc also puts the focus back on the button.
   */
  popover?: ReactNode
  popoverLabel?: string
  onDismiss?: () => void
  onAction: () => void
  /**
   * Press-and-hold (「누르고 말하기」): called when the button is pressed (pointer, Space/Enter) and released
   * (pointer up/cancel, key up). With these the click does nothing more.
   */
  onPressStart?: () => void
  onPressEnd?: () => void
  /** Shown as listening (a soft violet pulse; still under reduced motion). */
  listening?: boolean
}

export interface GlassDockProps {
  items: readonly GlassDockItem[]
  ariaLabel: string
  className?: string
  /** Stage/container element used to measure compact breakpoint (< compactThreshold px). Defaults to the dock's parent element. */
  containerRef?: RefObject<HTMLElement | null>
  compactThreshold?: number
  moreLabel?: string
  moreMenuLabel?: string
}

export function GlassDock({
  items,
  ariaLabel,
  className,
  containerRef,
  compactThreshold = 700,
  moreLabel = '추가 도구',
  moreMenuLabel = '추가 도구',
}: GlassDockProps) {
  const root = useRef<HTMLDivElement>(null)
  const [focusIndex, setFocusIndex] = useState(0)
  const [tooltipDismissed, setTooltipDismissed] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [compact, setCompact] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < compactThreshold : false,
  )
  const id = useId()

  useEffect(() => {
    const target = containerRef?.current ?? root.current?.parentElement
    if (!target) return
    const update = (width: number) => {
      if (width > 0) setCompact(width < compactThreshold)
    }
    // CSS px like the observer's contentRect (the screen rect ÷ the wide-window zoom, app-zoom.ts).
    update(target.getBoundingClientRect().width / appZoom())
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (entry) update(entry.contentRect.width)
    })
    observer.observe(target)
    return () => observer.disconnect()
  }, [containerRef, compactThreshold])

  const secondaryItems = items.filter((item) => item.secondary)
  // The 「…」 stands where the last folded tool was (its group), so tools folded from elsewhere keep their own place.
  const lastSecondary = secondaryItems.at(-1)
  // The item whose panel is open (one at a time). Folded into 「…」, it rises from the 「…」 button.
  const panelItem = items.find((item) => item.expanded && item.popover)
  const panelFolded = Boolean(compact && panelItem?.secondary)
  const panelKey = panelItem ? (panelFolded ? 'more' : panelItem.key) : null
  const moreVisible = compact && moreOpen && secondaryItems.length > 0 && !panelFolded
  const panelId = `${id}-panel`

  useEffect(() => {
    if (!moreVisible) return
    const outside = (event: PointerEvent) => {
      const slot = root.current?.querySelector('[data-dock-popover-slot]')
      if (event.target instanceof Node && !slot?.contains(event.target)) {
        setMoreOpen(false)
      }
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [moreVisible])

  const dismissPanel = panelItem?.onDismiss
  useEffect(() => {
    if (!panelKey) return
    const outside = (event: PointerEvent) => {
      const slot = root.current?.querySelector('[data-dock-panel-slot]')
      if (event.target instanceof Node && !slot?.contains(event.target)) dismissPanel?.()
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [panelKey, dismissPanel])

  // The panel takes the focus when it opens (the chosen option, else the first), so arrow keys work at once.
  useEffect(() => {
    if (!panelKey) return
    const frame = requestAnimationFrame(() => {
      const panel = root.current?.querySelector<HTMLElement>('[data-dock-panel]')
      // Disabled controls cannot take focus (e.g. a checked-but-disabled radio when the camera is off).
      const target =
        panel?.querySelector<HTMLElement>('input:not(:disabled):checked') ??
        panel?.querySelector<HTMLElement>('input:not(:disabled), button:not(:disabled)')
      target?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [panelKey])

  const moreItem: GlassDockItem = {
    key: 'more',
    label: moreLabel,
    tooltip: moreLabel,
    icon: 'more',
    expanded: moreVisible || panelFolded,
    hasPopup: 'true',
    controls: moreButtonControls({ moreVisible, panelFolded, menuId: `${id}-more-tools`, panelId }),
    dividerBefore: lastSecondary?.dividerBefore,
    group: lastSecondary?.group,
    onAction: () => {
      const next = moreButtonAction({ panelFolded, moreOpen })
      setMoreOpen(next.moreOpen)
      // (The focus stays on the 「…」 button that was pressed.)
      if (next.dismissPanel) panelItem?.onDismiss?.()
    },
  }

  const visibleItems: GlassDockItem[] = (() => {
    if (!compact || secondaryItems.length === 0) return [...items]
    const result: GlassDockItem[] = []
    for (const item of items) {
      if (item.secondary) {
        if (item === lastSecondary) result.push(moreItem)
      } else {
        result.push(item)
      }
    }
    return result
  })()

  const tabStop =
    !visibleItems[focusIndex] || visibleItems[focusIndex].disabled
      ? visibleItems.findIndex((item) => !item.disabled)
      : focusIndex

  function magnify(clientX: number) {
    if (compact || moreVisible || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const reach = 120 * appZoom() // 120 CSS px, on screen
    root.current?.querySelectorAll<HTMLElement>('[data-dock-slot]').forEach((slot) => {
      const rect = slot.getBoundingClientRect()
      const weight = Math.max(0, 1 - Math.abs(clientX - rect.left - rect.width / 2) / reach)
      slot.style.setProperty('--dock-weight', weight.toFixed(3))
    })
  }

  /**
   * The tooltip is centred on its button; where that would stick out of the stage (or the window) it moves inward by
   * just the overflow, so only an end button's tooltip is ever off-centre.
   */
  function fitTooltip(slot: HTMLElement) {
    const tip = slot.querySelector<HTMLElement>(':scope > .glass-dock-tooltip')
    if (!tip) return
    const zoom = appZoom()
    // The stage when the page names one, else the window the dock is in (the PIP window is another window).
    const view = slot.ownerDocument.defaultView ?? window
    const area = containerRef?.current?.getBoundingClientRect()
    const rect = slot.getBoundingClientRect()
    const center = rect.left + rect.width / 2
    const half = (tip.offsetWidth * zoom) / 2
    const edge = 8 * zoom
    const left = Math.max(area?.left ?? 0, 0) + edge
    const right = Math.min(area?.right ?? view.innerWidth, view.innerWidth) - edge
    const shift = center - half < left ? left - (center - half) : center + half > right ? right - (center + half) : 0
    tip.style.setProperty('--dock-tooltip-shift', `${Math.round((shift / zoom) * 10) / 10}px`)
  }

  function reset() {
    root.current?.querySelectorAll<HTMLElement>('[data-dock-slot]').forEach((slot) => {
      slot.style.setProperty('--dock-weight', '0')
    })
  }

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' && moreVisible) {
      setMoreOpen(false)
      root.current?.querySelector<HTMLButtonElement>('[data-action="more"]')?.focus()
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (event.key === 'Escape' && panelItem?.onDismiss) {
      panelItem.onDismiss()
      root.current?.querySelector<HTMLButtonElement>(`:scope > .glass-dock-item > button[data-action="${panelKey}"]`)?.focus()
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (event.target instanceof Element && event.target.closest('.glass-dock-popover')) return
    if (event.key === 'Escape') {
      setTooltipDismissed(true)
      event.stopPropagation()
      return
    }
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const enabled = visibleItems.flatMap((item, index) => (item.disabled ? [] : [index]))
    if (enabled.length === 0) return
    const current = Math.max(0, enabled.indexOf(tabStop))
    const next =
      event.key === 'Home'
        ? enabled[0]
        : event.key === 'End'
          ? enabled.at(-1)
          : enabled[(current + (event.key === 'ArrowRight' ? 1 : -1) + enabled.length) % enabled.length]
    if (next === undefined) return
    root.current?.querySelectorAll<HTMLButtonElement>(':scope > .glass-dock-item > button')[next]?.focus()
  }

  return (
    <div
      ref={root}
      role="toolbar"
      aria-label={ariaLabel}
      className={cn('glass-dock', className)}
      data-compact={compact || undefined}
      data-tooltip-dismissed={tooltipDismissed || undefined}
      onKeyDown={navigate}
      onPointerMove={(event) => {
        if (tooltipDismissed) setTooltipDismissed(false)
        if (event.pointerType === 'mouse') magnify(event.clientX)
      }}
      onPointerLeave={reset}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) reset()
      }}
    >
      {visibleItems.map((item, index) => {
        const previousGroup = visibleItems[index - 1]?.group
        const groupStarts = index > 0 && item.group !== undefined && item.group !== previousGroup
        return (
        <Fragment key={item.key}>
          {(item.dividerBefore || groupStarts) && (
            <span
              role="separator"
              aria-orientation="vertical"
              aria-label={groupStarts ? item.group : undefined}
              className="glass-dock-divider"
              data-group={groupStarts ? item.group : undefined}
            />
          )}
          <div
            className="glass-dock-item"
            data-dock-slot
            data-group={item.group}
            data-dock-popover-slot={item.key === 'more' || undefined}
            data-dock-panel-slot={item.key === panelKey || undefined}
            onPointerEnter={(event) => {
              const slot = event.currentTarget
              fitTooltip(slot)
              // The slot widens while the dock magnifies: once more when it has settled.
              window.setTimeout(() => fitTooltip(slot), 200)
            }}
            onBlur={
              item.key === 'more' || item.key === panelKey
                ? (event) => {
                    // A press inside that handed the focus to an ancestor (dock-panel.ts) is not leaving.
                    if (dockPanelFocusLeft(event.currentTarget, event.relatedTarget instanceof Node ? event.relatedTarget : null)) {
                      if (item.key === 'more') setMoreOpen(false)
                      if (item.key === panelKey) panelItem?.onDismiss?.()
                    }
                  }
                : undefined
            }
          >
            <button
              type="button"
              data-action={item.key}
              data-device={item.device || undefined}
              data-tone={item.tone === 'danger' ? 'danger' : undefined}
              aria-label={item.label}
              aria-describedby={`${id}-${item.key}`}
              aria-pressed={item.pressed}
              data-active={item.active || undefined}
              aria-expanded={item.expanded}
              aria-haspopup={item.hasPopup}
              aria-controls={item.controls ?? (item.key === panelKey && item.expanded ? panelId : undefined)}
              aria-keyshortcuts={item.shortcut}
              disabled={item.disabled}
              aria-disabled={item.unavailable || undefined}
              data-unavailable={item.unavailable || undefined}
              aria-busy={item.busy || undefined}
              data-listening={item.listening || undefined}
              tabIndex={tabStop === index ? 0 : -1}
              onClick={() => {
                if (item.onPressStart) return
                if (item.key === 'more') reset()
                item.onAction()
              }}
              onPointerDown={item.onPressStart ? (event) => {
                if (event.button !== 0) return
                event.preventDefault()
                event.currentTarget.setPointerCapture?.(event.pointerId)
                item.onPressStart?.()
              } : undefined}
              onPointerUp={item.onPressEnd ? () => item.onPressEnd?.() : undefined}
              onPointerCancel={item.onPressEnd ? () => item.onPressEnd?.() : undefined}
              // A press never outlives the focus or the pointer (Tab or an arrow key while holding, a lost capture).
              onLostPointerCapture={item.onPressEnd ? () => item.onPressEnd?.() : undefined}
              onBlur={item.onPressEnd ? () => item.onPressEnd?.() : undefined}
              onKeyDown={item.onPressStart ? (event) => {
                if (event.key !== ' ' && event.key !== 'Enter') return
                event.preventDefault()
                if (!event.repeat) item.onPressStart?.()
              } : undefined}
              onKeyUp={item.onPressEnd ? (event) => {
                if (event.key !== ' ' && event.key !== 'Enter') return
                event.preventDefault()
                item.onPressEnd?.()
              } : undefined}
              onFocus={(event) => {
                if (event.currentTarget.parentElement) fitTooltip(event.currentTarget.parentElement)
                setFocusIndex(index)
                setTooltipDismissed(false)
                if (event.currentTarget.matches(':focus-visible')) {
                  const rect = event.currentTarget.getBoundingClientRect()
                  magnify(rect.left + rect.width / 2)
                }
              }}
            >
              <Icon name={item.icon} size={22} />
            </button>
            <span id={`${id}-${item.key}`} role="tooltip" className="glass-dock-tooltip">
              {item.tooltip ?? item.label}
            </span>
            {item.key === panelKey && panelItem?.popover && (
              <div
                id={panelId}
                data-dock-panel
                role="dialog"
                aria-label={panelItem.popoverLabel ?? panelItem.label}
                className="glass-dock-popover glass-dock-panel"
                onPointerMove={(event) => event.stopPropagation()}
                // A press on a picture or a name keeps the focus in the panel (the label's click still picks its option).
                onMouseDown={(event) => { if (dockPanelPressKeepsFocus(event.target as Element, event.currentTarget)) event.preventDefault() }}
              >
                {panelItem.popover}
              </div>
            )}
            {item.key === 'more' && moreVisible && (
              <div
                id={`${id}-more-tools`}
                role="group"
                aria-label={moreMenuLabel}
                className="glass-dock-popover glass-dock-more"
                onPointerMove={(event) => event.stopPropagation()}
              >
                {secondaryItems.map((tool) => (
                  <button
                    key={tool.key}
                    type="button"
                    data-dock-secondary={tool.key}
                    disabled={tool.disabled}
                    aria-disabled={tool.unavailable || undefined}
                    aria-description={tool.unavailable ? tool.tooltip : undefined}
                    title={tool.unavailable ? tool.tooltip : undefined}
                    data-unavailable={tool.unavailable || undefined}
                    aria-pressed={tool.pressed}
                    data-active={tool.active || undefined}
                    aria-expanded={tool.expanded}
                    aria-haspopup={tool.hasPopup}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      setMoreOpen(false)
                      tool.onAction()
                    }}
                  >
                    <Icon name={tool.icon} size={20} />
                    <span>{tool.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </Fragment>
        )
      })}
    </div>
  )
}
