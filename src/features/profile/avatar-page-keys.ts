/**
 * ↑ ↓ choose the avatar from anywhere on the onboarding page (the hint beside the arc says so), not only once the
 * radios have the focus. `pageAvatarStep` is the guard: which key presses are the avatar's, and which belong to
 * whatever the focus is in (a text field, the birth date, a list, a menu, a dialog, a screen reader's own keys).
 */

/** What this reads of a DOM node (an `Element` fits; tests pass plain objects). */
export type KeyTargetNode = {
  tagName?: string
  isContentEditable?: boolean
  getAttribute?: (name: string) => string | null
  parentElement?: KeyTargetNode | null
}

export type PageKeyEvent = {
  key: string
  ctrlKey?: boolean
  metaKey?: boolean
  altKey?: boolean
  shiftKey?: boolean
  defaultPrevented?: boolean
  isComposing?: boolean
  target: unknown
}

/** Controls that read the arrow keys themselves (or are clicked, not moved through): the page leaves them alone. */
const OWN_KEYS_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'OPTION', 'BUTTON', 'A', 'SUMMARY', 'IFRAME', 'VIDEO', 'AUDIO', 'DIALOG'])
/** Roles of widgets that move with the arrow keys, and of layers over the page. */
const OWN_KEYS_ROLES = new Set([
  'slider', 'spinbutton', 'textbox', 'searchbox', 'combobox', 'listbox', 'option', 'menu', 'menubar', 'menuitem', 'menuitemcheckbox',
  'menuitemradio', 'radiogroup', 'radio', 'tab', 'tablist', 'toolbar', 'grid', 'gridcell', 'treegrid', 'tree', 'treeitem', 'scrollbar',
  'application', 'dialog', 'alertdialog',
])

/** The target and its ancestors; false for a target that is not a DOM node (the page itself, a window). */
function ownsArrowKeys(target: unknown): boolean | null {
  const first = target as KeyTargetNode | null
  if (!first || typeof first !== 'object' || typeof first.tagName !== 'string') return null
  for (let node: KeyTargetNode | null | undefined = first; node; node = node.parentElement) {
    const tag = node.tagName?.toUpperCase()
    if (tag && OWN_KEYS_TAGS.has(tag)) return true
    if (node.isContentEditable === true) return true
    const editable = node.getAttribute?.('contenteditable')
    if (editable !== null && editable !== undefined && editable !== 'false') return true
    const role = node.getAttribute?.('role')?.trim().toLowerCase().split(/\s+/)[0]
    if (role && OWN_KEYS_ROLES.has(role)) return true
    if (node.getAttribute?.('aria-modal') === 'true') return true
    // A custom control the keyboard can reach (tabindex 0 and up); -1 is the page container the focus is parked on.
    const tabindex = node.getAttribute?.('tabindex')
    if (tabindex !== null && tabindex !== undefined && tabindex.trim() !== '' && Number(tabindex) >= 0) return true
  }
  return false
}

/**
 * +1 (↓: the next avatar) or −1 (↑: the previous) when this key press is for the avatar picker, else null.
 * Not for: other keys, any modifier, a press something already handled (`defaultPrevented`) or an IME is composing, and a target
 * that is a text or date field, select, button, link, editable, a widget role (slider, list, menu, tabs, radio group, toolbar …),
 * a focusable custom control or inside a dialog. The body, the page container and plain content count as the page.
 */
export function pageAvatarStep(event: PageKeyEvent): 1 | -1 | null {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return null
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return null
  if (event.defaultPrevented || event.isComposing) return null
  if (ownsArrowKeys(event.target) === true) return null
  return event.key === 'ArrowDown' ? 1 : -1
}
