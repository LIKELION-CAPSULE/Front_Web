import test from 'node:test'
import assert from 'node:assert/strict'
import { CAMERA_BACKGROUND_CHOICES, CAMERA_BACKGROUND_IDS } from '../src/features/media/camera-backgrounds.ts'
import { CAMERA_BACKGROUND_TOOLTIP, cameraBackgroundMenu, cameraBackgroundPatch, selfViewPatch } from '../src/features/media/camera-background-menu.ts'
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

test('the button shows as on while anything but 「없음」 · 「내 모습」 is chosen (decision 2026-12-01: always usable, camera on or off)', () => {
  for (const choice of CAMERA_BACKGROUND_CHOICES) {
    assert.equal(cameraBackgroundMenu({ value: choice.id }).active, choice.id !== 'none', choice.id)
    assert.equal(cameraBackgroundMenu({ value: choice.id, selfView: 'camera' }).active, choice.id !== 'none', choice.id)
    assert.equal(cameraBackgroundMenu({ value: choice.id, selfView: 'avatar' }).active, true, choice.id)
  }
})

test('「보이는 모습」 saves like the background: one browser setting, unknown means 「내 모습」', () => {
  const storage = memoryStorage()
  const store = new ConnectionSettingsStore(storage, 4)
  assert.equal(store.getSnapshot().selfView, 'camera', 'default 「내 모습」')
  store.update(selfViewPatch('avatar'))
  assert.equal(new ConnectionSettingsStore(storage, 4).getSnapshot().selfView, 'avatar')
  for (const value of [undefined, null, '', 'still', 3]) assert.deepEqual(selfViewPatch(value), { selfView: 'camera' })
})

test('the tooltip is one fixed name (the camera and the choice do not change it) and no 「when it shows」 line is left', async () => {
  assert.equal(CAMERA_BACKGROUND_TOOLTIP, '내 화면 설정')
  const { readFileSync } = await import('node:fs')
  for (const file of ['../src/features/media/camera-background-menu.ts', '../src/features/media/components/CameraBackgroundMenu.tsx']) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /카메라를 켜면 (배경이 )?적용돼요|이 기기 안에서만 만들어요/, file)
    // Camera off, 「보이는 모습」 is only disabled: no visible line explains it — a screen reader hears one (sr-only) and a
    // hover `title` says it (the `offHint` const).
    assert.doesNotMatch(source.replace(/<span[^>]*className="sr-only"[^>]*>[^<]*<\/span>/g, '').replace(/const offHint = [^\n]*\n/, ''), /카메라가 꺼져/, file)
  }
})

test('the call\'s 「배경」 panel colours come from tokens, not hex literals', async () => {
  const { readFileSync } = await import('node:fs')
  const css = readFileSync(new URL('../src/features/mates/connections.css', import.meta.url), 'utf8')
  const rules = css.split('}').filter(rule => rule.includes('.call-background-'))
  assert.ok(rules.length >= 4)
  for (const rule of rules) assert.doesNotMatch(rule, /#[0-9a-fA-F]{3,8}\b/, rule.trim().split('{')[0])
})
