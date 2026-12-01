import assert from 'node:assert/strict'
import test from 'node:test'
import { DOCK_PANEL_FOCUSABLE, dockPanelFocusLeft, dockPanelPressKeepsFocus } from '../src/shared/ui/dock/dock-panel.ts'

/** A tiny tree with Node.contains semantics (a node contains itself and its descendants). */
class FakeNode {
  parent: FakeNode | null
  constructor(parent: FakeNode | null = null) { this.parent = parent }
  contains(other: FakeNode | null): boolean {
    for (let node = other; node; node = node.parent) if (node === this) return true
    return false
  }
}

test('regression 2026-12-01: a press on an option\'s picture hands the focus to <main tabIndex=-1>; the panel stays open', () => {
  // main > dock > slot > panel > label > picture; and a button elsewhere on the page.
  const main = new FakeNode()
  const dock = new FakeNode(main)
  const slot = new FakeNode(dock)
  const radio = new FakeNode(new FakeNode(new FakeNode(slot)))
  const elsewhere = new FakeNode(main)
  // Seen in Chrome: focusout INPUT (the checked radio) → relatedTarget MAIN; the panel closed before the click.
  assert.equal(dockPanelFocusLeft(slot, main), false, 'focus to an ancestor of the slot is a press inside, not leaving')
  assert.equal(dockPanelFocusLeft(slot, dock), false)
  assert.equal(dockPanelFocusLeft(slot, radio), false, 'moving between the panel\'s own options')
  assert.equal(dockPanelFocusLeft(slot, null), false, 'focus going nowhere (window blur) is left to the outside press')
  assert.equal(dockPanelFocusLeft(slot, elsewhere), true, 'Tab to another control closes it')
})

test('a press on what cannot take the focus keeps it in the panel; on a control of the panel it moves as usual', () => {
  const main = new FakeNode()
  const panel = new FakeNode(new FakeNode(main))
  const radio = new FakeNode(new FakeNode(panel))
  const at = (control: FakeNode | null) => ({ closest: (selector: string) => (selector === DOCK_PANEL_FOCUSABLE ? control : null) })
  assert.equal(dockPanelPressKeepsFocus(at(radio), panel), false, 'an input or a button of the panel')
  // An option's picture: the nearest focusable ancestor is <main tabIndex=-1>, outside the panel (seen in Chrome).
  assert.equal(dockPanelPressKeepsFocus(at(main), panel), true, 'a picture or a name whose only focusable ancestor is outside')
  assert.equal(dockPanelPressKeepsFocus(at(null), panel), true)
  assert.equal(dockPanelPressKeepsFocus(null, panel), true)
  for (const tag of ['input', 'button', 'select', 'textarea', 'a[href]', '[tabindex]']) assert.ok(DOCK_PANEL_FOCUSABLE.includes(tag))
})
