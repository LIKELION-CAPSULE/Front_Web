import assert from 'node:assert/strict'
import test from 'node:test'
import { moreButtonAction, moreButtonControls } from '../src/shared/ui/dock/dock-more.ts'

test('「…」 with a folded tool\'s panel open closes the panel and keeps the tool menu closed', () => {
  assert.deepEqual(moreButtonAction({ panelFolded: true, moreOpen: false }), { dismissPanel: true, moreOpen: false })
  // A stale `moreOpen` (set by an earlier press) cannot come back after the panel closes.
  assert.deepEqual(moreButtonAction({ panelFolded: true, moreOpen: true }), { dismissPanel: true, moreOpen: false })
})

test('「…」 with no panel open toggles the tool menu', () => {
  assert.deepEqual(moreButtonAction({ panelFolded: false, moreOpen: false }), { dismissPanel: false, moreOpen: true })
  assert.deepEqual(moreButtonAction({ panelFolded: false, moreOpen: true }), { dismissPanel: false, moreOpen: false })
})

test('「…」 aria-controls names the open menu, else the folded tool\'s open panel, else nothing', () => {
  const ids = { menuId: 'm', panelId: 'p' }
  assert.equal(moreButtonControls({ moreVisible: true, panelFolded: false, ...ids }), 'm')
  assert.equal(moreButtonControls({ moreVisible: false, panelFolded: true, ...ids }), 'p')
  assert.equal(moreButtonControls({ moreVisible: false, panelFolded: false, ...ids }), undefined)
})
