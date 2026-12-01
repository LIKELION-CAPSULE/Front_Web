import test from 'node:test'
import assert from 'node:assert/strict'
import { CAMERA_BACKGROUND_CHOICES, CAMERA_BACKGROUND_IDS } from '../src/features/media/camera-backgrounds.ts'
import {
  BACKGROUND_NOTE_CAMERA_OFF, BACKGROUND_NOTE_CAMERA_ON, cameraBackgroundMenu, cameraBackgroundPatch, cameraBackgroundTooltip,
} from '../src/features/media/camera-background-menu.ts'
import { ConnectionSettingsStore } from '../src/features/mates/connection-preferences.ts'

function memoryStorage() {
  const values = new Map<string, string>()
  return { values, getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } }
}

test('the dock menu choice is the settings value: the same patch, saved the same way, read back by the settings', () => {
  const storage = memoryStorage()
  const store = new ConnectionSettingsStore(storage, 3)
  for (const choice of CAMERA_BACKGROUND_CHOICES) {
    // The dock's panel sends this patch to updateSettings; the settings picker sends { cameraBackground: id } itself.
    assert.deepEqual(cameraBackgroundPatch(choice.id), { cameraBackground: choice.id })
    store.update(cameraBackgroundPatch(choice.id))
    assert.equal(store.getSnapshot().cameraBackground, choice.id)
    assert.equal(new ConnectionSettingsStore(storage, 3).getSnapshot().cameraBackground, choice.id, 'saved: another read (the settings window) sees it')
  }
  assert.equal(CAMERA_BACKGROUND_IDS.length, CAMERA_BACKGROUND_CHOICES.length, 'the menu offers every choice the settings offer')
})

test('an unknown choice from the menu means 「없음」, never an invalid saved value', () => {
  for (const value of [undefined, null, '', 'removed-picture', 7, {}]) assert.deepEqual(cameraBackgroundPatch(value), { cameraBackground: 'none' })
})

test('the button needs virtual background support; with the camera off the panel says when the choice shows', () => {
  assert.equal(cameraBackgroundMenu({ cameraOn: true, supported: false }).visible, false)
  assert.equal(cameraBackgroundMenu({ cameraOn: false, supported: true }).visible, true)
  assert.equal(cameraBackgroundMenu({ cameraOn: false, supported: true }).note, BACKGROUND_NOTE_CAMERA_OFF)
  assert.equal(BACKGROUND_NOTE_CAMERA_OFF, '카메라를 켜면 배경이 적용돼요')
  assert.equal(cameraBackgroundMenu({ cameraOn: true, supported: true }).note, BACKGROUND_NOTE_CAMERA_ON)
})

test('the tooltip names the current choice and, with the camera off, when it shows', () => {
  assert.equal(cameraBackgroundTooltip({ value: 'blur', cameraOn: true }), '배경 · 흐림')
  assert.equal(cameraBackgroundTooltip({ value: 'none', cameraOn: false }), '배경 · 없음 · 카메라를 켜면 적용돼요')
})

test('the call\'s 「배경」 panel colours come from tokens, not hex literals', async () => {
  const { readFileSync } = await import('node:fs')
  const css = readFileSync(new URL('../src/features/mates/connections.css', import.meta.url), 'utf8')
  const rules = css.split('}').filter(rule => rule.includes('.call-background-'))
  assert.ok(rules.length >= 4)
  for (const rule of rules) assert.doesNotMatch(rule, /#[0-9a-fA-F]{3,8}\b/, rule.trim().split('{')[0])
})
