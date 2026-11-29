import assert from 'node:assert/strict'
import test from 'node:test'
import { callWorldChoice, recallCallWorld, rememberCallWorld } from '../src/features/mates/call-world-choice.ts'
import { callWorld } from '../src/features/mates/call-world.ts'
import { mateWorldsForStage } from '../src/features/mates/mate-worlds.ts'

function memoryStore() {
  const values = new Map<string, string>()
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value) }
}

const content = [
  { episode: 1, place: '교실', title: '노을 진 방과 후 교실', backgroundUrl: '/w/1.webp' },
  { episode: 3, place: '카페', title: '주말 오후의 카페', backgroundUrl: '/w/3.webp', backgroundPortraitUrl: '/w/3-portrait.webp' },
]

test('only an open world with content can be chosen for a call', () => {
  const worlds = mateWorldsForStage(3, { content })
  assert.deepEqual(callWorldChoice(worlds[2]), {
    episode: 3,
    place: '카페',
    placeholder: false,
    title: '주말 오후의 카페',
    backgroundUrl: '/w/3.webp',
    backgroundPortraitUrl: '/w/3-portrait.webp',
  })
  assert.equal(callWorldChoice(worlds[1]), null, 'open but 「준비 중」')
  assert.equal(callWorldChoice(mateWorldsForStage(1, { content })[2]), null, 'locked')
})

test('the choice is kept per connection and names the call world', () => {
  const store = memoryStore()
  const chosen = callWorldChoice(mateWorldsForStage(3, { content })[2])
  assert.ok(chosen)
  rememberCallWorld('41', chosen, store)
  assert.deepEqual(recallCallWorld('41', store), chosen)
  assert.equal(recallCallWorld('42', store), null, 'another connection starts in the usual room')
  assert.equal(recallCallWorld(null, store), null)
  // The chosen world wins over the newest one the stage opened.
  assert.equal(callWorld({ selected: recallCallWorld('41', store), stage: 5, content })?.episode, 3)
})

test('unreadable or broken values are ignored', () => {
  const store = memoryStore()
  store.setItem('capsule-call-world:1', '{')
  store.setItem('capsule-call-world:2', JSON.stringify({ episode: 0, place: '카페' }))
  store.setItem('capsule-call-world:3', JSON.stringify({ episode: 2, place: ' ' }))
  for (const id of ['1', '2', '3']) assert.equal(recallCallWorld(id, store), null)
  assert.equal(recallCallWorld('1', null), null)
})
