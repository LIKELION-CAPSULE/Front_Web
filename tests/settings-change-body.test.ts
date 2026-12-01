import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_CONNECTION_SETTINGS, mateVoicePatch, type ConnectionSettings } from '../src/features/mates/connection-preferences.ts'
import { settingsChangeBody, toServerSettings } from '../src/features/mates/connection-settings-sync.ts'

// Production bug (review 2026-12-02): before (or without) 29 GET /me/settings the browser copy holds the default
// `voice: true` while the server may hold `voiceEnabled: false`. Turning 메이트 음성 on patched `voice: true` over
// `voice: true`: the old diff sent nothing for it, so the server kept voice off.
test('메이트 음성 on sends voiceEnabled: true even when the browser copy already said voice: true', () => {
  const before: ConnectionSettings = { ...DEFAULT_CONNECTION_SETTINGS, voice: true, voiceOptIn: false }
  const patch = mateVoicePatch(true)
  const after = { ...before, ...patch }
  // The old diff: only voiceOptIn changed (browser only) → an empty body.
  const diff = Object.fromEntries((Object.keys(after) as (keyof ConnectionSettings)[]).filter(key => after[key] !== before[key]).map(key => [key, after[key]]))
  assert.deepEqual(toServerSettings(diff), {})
  assert.deepEqual(settingsChangeBody(before, after, patch), { voiceEnabled: true })
})

test('changed keys go out with the browser copy\'s values; browser-only keys never do', () => {
  const before: ConnectionSettings = { ...DEFAULT_CONNECTION_SETTINGS }
  assert.deepEqual(settingsChangeBody(before, { ...before, volume: 40 }, { volume: 40 }), { voiceVolume: 40 })
  assert.deepEqual(settingsChangeBody(before, { ...before, gaze: !before.gaze }, { gaze: !before.gaze }), {})
  assert.deepEqual(settingsChangeBody(before, { ...before, voice: false, voiceOptIn: false }, mateVoicePatch(false)), { voiceEnabled: false })
  // A key set to the same value as before is still sent (the server copy may differ); nothing set, nothing changed: nothing.
  assert.deepEqual(settingsChangeBody(before, before, { mode: before.mode }), toServerSettings({ mode: before.mode }))
  assert.deepEqual(settingsChangeBody(before, before, {}), {})
})
