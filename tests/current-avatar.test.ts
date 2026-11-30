import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveCurrentAvatar } from '../src/features/profile/current-avatar.ts'

const avatars = [{ id: 1, name: '기본 아바타', thumbnailUrl: '/haru.png' }, { id: 2, name: '히요리', thumbnailUrl: '/hiyori.png' }]

test('the account’s avatar from the server, or the choice whose thumbnail is the profile image', () => {
  assert.deepEqual(resolveCurrentAvatar(2, avatars, '/x.png'), { current: 2, removed: false, choices: avatars })
  assert.deepEqual(resolveCurrentAvatar(undefined, avatars, '/hiyori.png'), { current: 2, removed: false, choices: avatars })
})

test('unknown: a 「현재 아바타」 entry first, nothing saved for it', () => {
  const resolved = resolveCurrentAvatar(undefined, avatars, '/old.png')
  assert.equal(resolved.current, undefined)
  assert.deepEqual(resolved.choices[0], { id: 0, name: '현재 아바타', thumbnailUrl: '/old.png' })
  assert.equal(resolved.choices.length, 3)
})

test('an avatar the server no longer lists: shown as the default (the first choice), and never saved by itself', () => {
  const resolved = resolveCurrentAvatar(3, avatars, '/removed.png')
  assert.deepEqual(resolved, { current: undefined, removed: true, choices: avatars }, 'no stale entry; PATCH /me leaves avatarId out')
})

test('the choices not loaded yet: the account’s avatar is kept as it is', () => {
  assert.deepEqual(resolveCurrentAvatar(3, [], undefined), { current: 3, removed: false, choices: [] })
})
