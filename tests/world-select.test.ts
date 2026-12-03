import test from 'node:test'
import assert from 'node:assert/strict'
import { choosableWorlds, chosenWorldEpisode, defaultWorldEpisode, episodeCode, needsEpisodePick, offersWorldChoice, worldConnectOption, worldSelection } from '../src/features/mates/world-select.ts'
import { keepCallWorldStage } from '../src/features/mates/call-world.ts'
import { mateWorldsForStage, worldContentFromEpisodes, type MateWorldContent } from '../src/features/mates/mate-worlds.ts'

/** Five places; `selectable` as 50 would say it for each (undefined: not sent). */
const content = (selectable: boolean | undefined): MateWorldContent[] =>
  [1, 2, 3, 4, 5].map(episode => ({ episode, place: `장소${episode}`, ...(selectable === undefined ? {} : { selectable }) }))
// Stage 3: EP01–03 open, EP04–05 locked. The new contract: every open world choosable.
const worlds = mateWorldsForStage(3, { content: content(true) })
// Today's server before all five are open: `selectable` false (or not sent).
const oldWorlds = mateWorldsForStage(3, { content: content(false) })
const unsentWorlds = mateWorldsForStage(3, { content: content(undefined) })

test('episode codes', () => {
  assert.equal(episodeCode(1), 'EP01')
  assert.equal(episodeCode(5), 'EP05')
})

test('50 selectable: the item\'s own, else the response\'s, else not choosable', () => {
  const response = (top: unknown, item?: unknown) => worldContentFromEpisodes({ selectable: top, episodes: [{ code: 'EP01', title: '교실', ...(item === undefined ? {} : { selectable: item }) }] })[0]?.selectable
  assert.equal(response(true), true)
  assert.equal(response(false), false)
  assert.equal(response(false, true), true, 'the item wins')
  assert.equal(response(true, false), false)
  assert.equal(response(undefined), undefined)
  assert.equal(response('yes', 'yes'), undefined, 'only booleans count')
})

test('a world is selectable only open, with content and said so by the server', () => {
  assert.deepEqual(worlds.map(world => world.selectable), [true, true, true, false, false])
  assert.deepEqual(oldWorlds.map(world => world.selectable), [false, false, false, false, false])
  assert.deepEqual(unsentWorlds.map(world => world.selectable), [false, false, false, false, false])
  // Placeholders (no content) are never choosable.
  assert.ok(mateWorldsForStage(3, { content: [{ episode: 1, selectable: true }] }).every(world => !world.selectable))
})

test('new contract: every open world is choosable and the choice is offered', () => {
  assert.deepEqual(choosableWorlds(worlds, 'EP03').map(world => world.episode), [1, 2, 3])
  assert.equal(offersWorldChoice(worlds, 'EP03'), true)
})

test('old contract (today\'s server before all five are open): only the server\'s own world, no choice offered', () => {
  assert.deepEqual(choosableWorlds(oldWorlds, 'EP03').map(world => world.episode), [3])
  assert.equal(offersWorldChoice(oldWorlds, 'EP03'), false)
  assert.equal(offersWorldChoice(unsentWorlds, 'EP03'), false)
  assert.equal(offersWorldChoice(oldWorlds, null), false)
  // All five open (today's server says selectable then): the choice opens.
  assert.equal(offersWorldChoice(mateWorldsForStage(5, { content: content(true) }), 'EP05'), true)
})

test('one choosable world besides the server\'s own: two choices, offered', () => {
  const one = mateWorldsForStage(3, { content: content(false).map(item => (item.episode === 1 ? { ...item, selectable: true } : item)) })
  assert.deepEqual(choosableWorlds(one, 'EP03').map(world => world.episode), [1, 3])
  assert.equal(offersWorldChoice(one, 'EP03'), true)
  // …and the server's own being that same world: one choice, not offered.
  assert.equal(offersWorldChoice(one, 'EP01'), false)
})

test('the picker starts on the server\'s next world (50 current) while it is open', () => {
  assert.equal(defaultWorldEpisode(worlds, 'EP02'), 2)
  assert.equal(defaultWorldEpisode(worlds, 'ep01'), 1)
})

test('without a usable current: the newest choosable world; none: null', () => {
  assert.equal(defaultWorldEpisode(worlds, null), 3)
  assert.equal(defaultWorldEpisode(worlds, 'EP04'), 3, 'a locked current falls back')
  assert.equal(defaultWorldEpisode(worlds, 'EP9'), 3)
  assert.equal(defaultWorldEpisode(oldWorlds, null), null, 'nothing the server takes: its own pick')
  assert.equal(defaultWorldEpisode(mateWorldsForStage(3, { met: false, content: content(true) }), 'EP01'), null)
})

test('the user\'s choice wins while choosable; a locked, unknown or unselectable choice falls back', () => {
  assert.equal(chosenWorldEpisode(worlds, 'EP03', 2), 2)
  assert.equal(chosenWorldEpisode(worlds, 'EP03', 4), 3, 'EP04 is locked at stage 3')
  assert.equal(chosenWorldEpisode(worlds, 'EP02', null), 2)
  assert.equal(chosenWorldEpisode(worlds, 'EP02', 9), 2)
  assert.equal(chosenWorldEpisode(oldWorlds, 'EP03', 1), 3, 'open but not taken by the server')
})

test('51 only when the world is not already the server\'s next one', () => {
  assert.equal(needsEpisodePick(2, 'EP02'), false)
  assert.equal(needsEpisodePick(2, 'EP03'), true)
  assert.equal(needsEpisodePick(2, null), true, 'unknown current: ask')
})

test('the picker (내 메이트 · 메이트 상세): shown only when ready with two or more choices', () => {
  assert.deepEqual(worldSelection({ worlds, current: 'EP03', ready: true, choice: null }), { choosable: [1, 2, 3], chosen: 3 })
  assert.deepEqual(worldSelection({ worlds, current: 'EP03', ready: true, choice: 1 }), { choosable: [1, 2, 3], chosen: 1 })
  // Not ready (50 loading, never met, a mate still loading): hidden.
  assert.equal(worldSelection({ worlds, current: 'EP03', ready: false, choice: 1 }), null)
  assert.equal(worldSelection({ worlds: null, current: 'EP03', ready: true, choice: null }), null)
  // Today's server (old contract): hidden, the connect button goes to the server's world.
  assert.equal(worldSelection({ worlds: oldWorlds, current: 'EP03', ready: true, choice: 1 }), null)
  // Never met: every world locked.
  assert.equal(worldSelection({ worlds: mateWorldsForStage(3, { met: false, content: content(true) }), current: 'EP01', ready: true, choice: null }), null)
})

test('the connect option: 51 only for a world other than the server\'s next one', () => {
  const onLocked = () => {}
  assert.equal(worldConnectOption({ chosen: 3, current: 'EP03', serverMateId: 7 }), undefined)
  assert.equal(worldConnectOption({ chosen: null, current: 'EP03', serverMateId: 7 }), undefined)
  assert.equal(worldConnectOption({ chosen: 2, current: 'EP03', serverMateId: null }), undefined)
  assert.deepEqual(worldConnectOption({ chosen: 2, current: 'EP03', serverMateId: 7, onLocked }), { mateServerId: 7, code: 'EP02', onPicked: undefined, onLocked })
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
