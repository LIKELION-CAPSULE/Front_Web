import test from 'node:test'
import assert from 'node:assert/strict'
import { pageAvatarStep, type KeyTargetNode } from '../src/features/profile/avatar-page-keys.ts'

/** A minimal DOM node: tag, attributes, an optional parent. */
function node(tagName: string, attributes: Record<string, string> = {}, parentElement: KeyTargetNode | null = null, isContentEditable = false): KeyTargetNode {
  return { tagName, isContentEditable, getAttribute: name => attributes[name] ?? null, parentElement }
}
const body = node('BODY')
const main = node('MAIN', { tabindex: '-1' }, body)
const down = (target: unknown, extra: Record<string, unknown> = {}) => pageAvatarStep({ key: 'ArrowDown', target, ...extra })

test('↓ is the next avatar, ↑ the previous, on the body, the page container and plain content', () => {
  for (const target of [body, main, node('DIV', {}, main), node('P', {}, node('SECTION', {}, main)), node('H1', { tabindex: '-1' }, main), node('FIELDSET', {}, main)]) {
    assert.equal(down(target), 1)
    assert.equal(pageAvatarStep({ key: 'ArrowUp', target }), -1)
  }
  // Not a DOM node (the document or window as the target): still the page.
  assert.equal(down({}), 1)
  assert.equal(down(null), 1)
})

test('other keys, modifiers, a handled press and an IME composition are not the avatar\'s', () => {
  for (const key of ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageDown', 'Enter', 'a', ' ', 'Tab']) assert.equal(pageAvatarStep({ key, target: body }), null, key)
  for (const modifier of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey']) assert.equal(down(body, { [modifier]: true }), null, modifier)
  assert.equal(down(body, { defaultPrevented: true }), null)
  assert.equal(down(body, { isComposing: true }), null)
})

test('text, date, select, button and link controls keep their arrows', () => {
  for (const tag of ['INPUT', 'TEXTAREA', 'SELECT', 'OPTION', 'BUTTON', 'A', 'SUMMARY', 'DIALOG']) assert.equal(down(node(tag, {}, main)), null, tag)
  // The avatar radios are inputs too: their own keydown handles them.
  assert.equal(down(node('INPUT', { type: 'radio' }, node('LABEL', {}, main))), null)
  // Inside a control: the icon in a button, a part of a custom date field.
  assert.equal(down(node('SPAN', {}, node('BUTTON', {}, main))), null)
  assert.equal(down(node('SPAN', {}, node('DIV', { role: 'group' }, node('INPUT', {}, main)))), null)
})

test('editable content, widget roles, focusable custom controls and dialogs are left alone', () => {
  assert.equal(down(node('DIV', {}, main, true)), null)
  assert.equal(down(node('DIV', { contenteditable: 'true' }, main)), null)
  assert.equal(down(node('DIV', { contenteditable: '' }, main)), null)
  assert.equal(down(node('DIV', { contenteditable: 'false' }, main)), 1, 'contenteditable=false is plain content')
  for (const role of ['slider', 'spinbutton', 'textbox', 'combobox', 'listbox', 'option', 'menu', 'menuitem', 'radiogroup', 'tab', 'tablist', 'toolbar', 'grid', 'tree', 'application', 'dialog', 'alertdialog']) {
    assert.equal(down(node('DIV', { role }, main)), null, role)
    assert.equal(down(node('SPAN', {}, node('DIV', { role }, main))), null, `inside ${role}`)
  }
  assert.equal(down(node('DIV', { role: 'MENU extra' }, main)), null, 'case and extra role tokens')
  assert.equal(down(node('DIV', { role: 'presentation' }, main)), 1)
  assert.equal(down(node('DIV', { tabindex: '0' }, main)), null, 'a focusable custom control')
  assert.equal(down(node('DIV', { tabindex: '3' }, main)), null)
  assert.equal(down(node('DIV', { tabindex: '-1' }, main)), 1, 'the parked focus is the page')
  assert.equal(down(node('DIV', {}, node('DIV', { 'aria-modal': 'true' }, body))), null, 'a modal layer')
})
