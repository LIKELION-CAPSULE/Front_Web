import test from 'node:test'
import assert from 'node:assert/strict'
import { removeAccountSnapshots, removeSignedOutSnapshots, removeTabAccountState } from '../src/features/auth/account-storage.ts'

test('withdrawal removes only the selected account recovery data', () => {
  const values = new Map([
    ['capsule-presence:7:100', 'presence'], ['capsule-session:7:100', 'session'],
    ['capsule-presence:7:101', 'presence'], ['capsule-session:70:100', 'another account'],
    ['capsule-presence:8:100', 'another account'], ['unrelated-preference', 'keep'],
    ['capsule-saved-rooms:7', '["101"]'], ['capsule-saved-rooms:70', '["102"]'],
    ['capsule-goal-notice:7:100:180', '1'], ['capsule-goal-notice:70:100:180', '1'],
  ])
  const storage = {
    get length() { return values.size },
    key: (index: number) => [...values.keys()][index] ?? null,
    removeItem: (key: string) => { values.delete(key) },
  }
  removeAccountSnapshots(storage, 7)
  assert.deepEqual([...values.keys()], ['capsule-session:70:100', 'capsule-presence:8:100', 'unrelated-preference', 'capsule-saved-rooms:70', 'capsule-goal-notice:70:100:180'])
})

const memory = (entries: [string, string][]) => {
  const values = new Map(entries)
  return {
    values,
    get length() { return values.size },
    key: (index: number) => [...values.keys()][index] ?? null,
    removeItem: (key: string) => { values.delete(key) },
  }
}

test('withdrawal also removes the account’s notes, marks and per-mate state, and nothing of account 70', () => {
  const own = [
    'capsule-beta-cache:v1:7', 'capsule-dummy:v1:7', 'capsule-pip-speech:v1:7', 'capsule-connection-settings:v1:7',
    'capsule-stt-notice:v1:7', 'capsule-voice-intro:v1:7', 'capsule-tour-seen:v1:7', 'capsule-attendance-received:7',
    'capsule-mate-alert:v1:7:42', 'capsule-affinity-seen:7:42', 'capsule-jar-visit:v1:7:42',
  ]
  const others = [
    'capsule-beta-cache:v1:70', 'capsule-voice-intro:v1:70', 'capsule-tour-seen:v1:70', 'capsule-attendance-received:70',
    'capsule-mate-alert:v1:70:42', 'capsule-mate-alert:v1:guest:42', 'capsule-affinity-seen:70:42', 'capsule-jar-visit:v1:70:42',
    'capsule-device:v1', 'capsule-onboarding-draft:v1',
  ]
  const storage = memory([...own, ...others].map(key => [key, 'x']))
  removeAccountSnapshots(storage, 7)
  assert.deepEqual([...storage.values.keys()], others)
})

test('signing out removes only the plain-text conversations and records; settings and marks stay', () => {
  const kept = [
    'capsule-connection-settings:v1:7', 'capsule-pip-speech:v1:7', 'capsule-stt-notice:v1:7', 'capsule-voice-intro:v1:7',
    'capsule-tour-seen:v1:7', 'capsule-session:7:100', 'capsule-presence:7:100', 'capsule-device:v1',
  ]
  const storage = memory([['capsule-beta-cache:v1:7', '{}'], ['capsule-dummy:v1:7', '{}'], ['capsule-saved-rooms:7', '[]'], ['capsule-beta-cache:v1:70', '{}'], ...kept.map(key => [key, 'x'] as [string, string])])
  removeSignedOutSnapshots(storage, 7)
  assert.deepEqual([...storage.values.keys()], ['capsule-beta-cache:v1:70', ...kept], 'one account: only its own')
  removeSignedOutSnapshots(storage)
  assert.deepEqual([...storage.values.keys()], kept, 'no account known: every account’s conversations, still no settings')
})

test('withdrawal clears this tab’s sign-in, signup, tour and call leftovers but keeps the device id', () => {
  const removed = ['capsule-login-provider', 'capsule-kakao', 'capsule-kakao-signup', 'capsule-onboarding-draft:v1', 'capsule-tour-origin', 'capsule-tour-next', 'capsule-call-intimacy:31', 'capsule-call-background:31', 'capsule-call-taps:31', 'capsule-call-outfit:31']
  const kept = ['capsule-device:v1', 'capsule-referral-link:v1', 'unrelated']
  const storage = memory([...removed, ...kept].map(key => [key, 'x']))
  removeTabAccountState(storage)
  assert.deepEqual([...storage.values.keys()], kept)
})
