import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { MateTap, onMate, TAP_COOLDOWN_MS } from '../src/features/mates/mate-tap.ts'

test('a tap reacts once per cooldown, never while the mate is answering', () => {
  const tap = new MateTap(() => 0)
  const first = tap.tap('chaerin', 1, false, 0)
  assert.deepEqual(first, { face: 'contempt', line: '…왜. 화면은 왜 눌러.', audio: '/voice/tap/chaerin/EP01-1.mp3' })
  assert.equal(tap.tap('chaerin', 1, false, TAP_COOLDOWN_MS - 1), null, 'rapid taps do not pile up')
  assert.equal(tap.tap('chaerin', 1, true, TAP_COOLDOWN_MS), null, 'a reply on its way keeps the stage')
})

test('lines come from the connection scene, at random, never the same one twice in a row', () => {
  const tap = new MateTap(() => 0.5) // always index 3
  assert.equal(tap.tap('dohyun', 4, false, 0)?.audio, '/voice/tap/dohyun/EP04-4.mp3')
  assert.equal(tap.tap('dohyun', 4, false, 2000)?.audio, '/voice/tap/dohyun/EP04-5.mp3', 'the same pick moves one on')
  assert.equal(new MateTap(() => 0).tap('dohyun', null, false, 0)?.audio, '/voice/tap/dohyun/EP01-1.mp3', 'no scene: the first')
  assert.equal(new MateTap(() => 0).tap('chaerin', 9, false, 0)?.audio, '/voice/tap/chaerin/EP01-1.mp3', 'unknown scene: the first')
  assert.deepEqual(new MateTap().tap('someone', 1, false, 0), { face: 'happy', line: '응?', audio: null })
})

test('every line has its voice file', () => {
  for (const mate of ['chaerin', 'dohyun']) {
    for (let scene = 1; scene <= 5; scene++) {
      for (let i = 0; i < 7; i++) {
        const tap = new MateTap(() => i / 7)
        const audio = tap.tap(mate, scene, false, 0)!.audio!
        assert.ok(existsSync(new URL(`../public${audio}`, import.meta.url)), audio)
      }
    }
  }
})

test('only the mate herself takes the tap (the middle of the tile, below the very top)', () => {
  const rect = { left: 0, top: 0, width: 1000, height: 800 }
  assert.ok(onMate(rect, 500, 300))
  assert.ok(!onMate(rect, 100, 300), 'the room at the side')
  assert.ok(!onMate(rect, 500, 20), 'above her head')
})
