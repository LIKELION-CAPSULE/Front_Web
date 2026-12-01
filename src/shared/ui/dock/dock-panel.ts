/*
 * Focus rules of a dock item's panel (GlassDock `popover`, e.g. the call's 「배경」). A press on a part of the panel that
 * cannot take the focus (an option's picture or name, the title, the padding) makes the browser hand the focus to the
 * nearest focusable ancestor — on the call screen `<main tabIndex={-1}>`. The panel used to read that as 「the focus left」
 * and closed on mousedown, before the click: choosing an option with the mouse closed the panel and changed nothing
 * (2026-12-01, 「배경을 골라도 적용이 안 돼요」).
 */

/** What can take the focus inside a panel; a press anywhere else keeps the focus where it is. */
export const DOCK_PANEL_FOCUSABLE = 'input, button, select, textarea, a[href], [tabindex]'

type NodeLike = { contains(other: NodeLike | null): boolean }
type Pressed = { closest?: (selector: string) => NodeLike | null } | null | undefined

/**
 * Whether a mousedown on `target` inside `panel` should keep the focus where it is (`preventDefault`): unless it lands
 * on a control of the panel itself (a focusable ancestor outside it, like `<main tabIndex={-1}>`, does not count).
 */
export function dockPanelPressKeepsFocus(target: Pressed, panel: NodeLike) {
  const control = target?.closest?.(DOCK_PANEL_FOCUSABLE) ?? null
  return !control || !panel.contains(control)
}

/**
 * Whether the focus moving from the panel's slot to `next` means the user left the panel (Tab, another control) — not a
 * press inside it that handed the focus to an ancestor of the slot, nor the focus going nowhere.
 */
export function dockPanelFocusLeft(slot: NodeLike, next: NodeLike | null) {
  if (!next) return false
  return !slot.contains(next) && !next.contains(slot)
}
