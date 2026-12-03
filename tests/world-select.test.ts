import test from 'node:test'
import assert from 'node:assert/strict'
import { chosenWorldEpisode, defaultWorldEpisode, episodeCode, needsEpisodePick } from '../src/features/mates/world-select.ts'
import { keepCallWorldStage } from '../src/features/mates/call-world.ts'
import { mateWorldsForStage } from '../src/features/mates/mate-worlds.ts'

// Stage 3: EP01–03 open, EP04–05 locked.
const worlds = mateWorldsForStage(3)

test('episode codes', () => {
  assert.equal(episodeCode(1), 'EP01')
  assert.equal(episodeCode(5), 'EP05')
})

test('the picker starts on the server\'s next world (50 current) while it is open', () => {
  assert.equal(defaultWorldEpisode(worlds, 'EP02'), 2)
  assert.equal(defaultWorldEpisode(worlds, 'ep01'), 1)
})

test('without a usable current: the newest open world; none open: null', () => {
  assert.equal(defaultWorldEpisode(worlds, null), 3)
  assert.equal(defaultWorldEpisode(worlds, 'EP04'), 3, 'a locked current falls back')
  assert.equal(defaultWorldEpisode(worlds, 'EP9'), 3)
  assert.equal(defaultWorldEpisode(mateWorldsForStage(3, { met: false }), 'EP01'), null)
})

test('the user\'s choice wins while open; a locked or unknown choice falls back', () => {
  assert.equal(chosenWorldEpisode(worlds, 'EP03', 2), 2)
  assert.equal(chosenWorldEpisode(worlds, 'EP03', 4), 3, 'EP04 is locked at stage 3')
  assert.equal(chosenWorldEpisode(worlds, 'EP02', null), 2)
  assert.equal(chosenWorldEpisode(worlds, 'EP02', 9), 2)
})

test('51 only when the world is not already the server\'s next one', () => {
  assert.equal(needsEpisodePick(2, 'EP02'), false)
  assert.equal(needsEpisodePick(2, 'EP03'), true)
  assert.equal(needsEpisodePick(2, null), true, 'unknown current: ask')
})

test('call world chip: the stage the call started with stays for the connection', () => {
  const first = keepCallWorldStage(null, '7', 3)
  assert.deepEqual(first, { id: '7', stage: 3 })
  // A 21 stageUp raises the stage: the chip's stage does not move (same object back).
  assert.equal(keepCallWorldStage(first, '7', 4), first)
  // No stage yet: nothing kept; another connection starts over.
  assert.equal(keepCallWorldStage(null, '7', undefined), null)
  assert.deepEqual(keepCallWorldStage(first, '8', 4), { id: '8', stage: 4 })
  assert.equal(keepCallWorldStage(first, null, 4), first)
})
