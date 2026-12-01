import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { BRAND_MATE_ID, DEFAULT_WORLD_FIGURE, MATES, isMateId, mateConfig, worldFigurePlacement, type MateLineKey } from '../src/features/mates/mate-registry.ts'
import { availableMates, launchMateId, launchMates, mateHandwriting, mateProfile } from '../src/features/mates/catalog.ts'
import { HANDWRITING_FAMILY } from '../src/features/mates/handwriting.ts'
import { MATE_LINES, mateLine } from '../src/features/mates/mate-lines.ts'
import { MateTap } from '../src/features/mates/mate-tap.ts'
import { sampleMateWorlds } from '../src/features/mates/mate-world-samples.ts'
import { capsuleJarTheme, CHAERIN_JAR_THEME, MATE_FALLBACK_HUES, MATE_HUE_RANGE, mateThemeFromHue } from '../src/features/mates/capsule-jar/capsule-jar-theme.ts'
import { chaerinVoice, voiceFor } from '../src/features/records/mate-comment.ts'
import { LOCAL_MATES, localMate } from '../src/features/local-demo/store.ts'
import { LOCAL_V2_MODELS } from '../src/features/local-demo/local-asset-urls.ts'
import { localAssetsPlugin } from '../server/local-assets.ts'

const exists = (path: string) => existsSync(new URL(path, import.meta.url))
const LINE_KEYS: readonly MateLineKey[] = ['greet', 'returnAfterLong', 'quiet', 'praised', 'question', 'farewell', 'away', 'back', 'breakStart', 'breakEnd', 'goalDone', 'givingUp', 'cheer']
const unique = (values: readonly unknown[]) => new Set(values).size === values.length

test('registry: every mate has the required fields, with unique ids, server names and mock ids', () => {
  assert.ok(MATES.length >= 2)
  assert.ok(unique(MATES.map(mate => mate.id)), 'ids')
  assert.ok(unique(MATES.flatMap(mate => mate.serverNames.map(name => name.replace(/\s+/g, '')))), 'a server name maps to one mate')
  assert.ok(unique(MATES.map(mate => mate.local.characterId)), 'mock character ids')
  for (const mate of MATES) {
    assert.match(mate.id, /^[a-z][a-z0-9-]*$/, `${mate.id}: a lower-case slug (routes, folders)`)
    const { profile } = mate
    for (const field of ['name', 'introduction', 'role', 'intro', 'firstLine', 'farewellLine', 'relationTag', 'callTag'] as const) {
      assert.ok(profile[field]?.trim(), `${mate.id}: profile.${field}`)
    }
    assert.ok(['all', 'adult', '15'].includes(profile.ageRating), `${mate.id}: ageRating`)
    assert.ok(Object.hasOwn(HANDWRITING_FAMILY, profile.handwriting), `${mate.id}: a declared handwriting font`)
    assert.equal(mate.serverNames[0], profile.name, `${mate.id}: its own name is the preferred server name`)
    for (const key of LINE_KEYS) assert.ok(mate.lines[key]?.trim(), `${mate.id}: lines.${key}`)
    assert.ok(mate.local.replyFaces.length > 0 && mate.local.replyFaces.every(Boolean), `${mate.id}: local.replyFaces`)
    for (const type of ['AWAY', 'RETURN', 'IDLE_TALK'] as const) assert.ok(mate.local.reactionFaces[type], `${mate.id}: local.reactionFaces.${type}`)
    assert.ok(mate.local.serverName.trim() && mate.local.modelFolder.trim(), `${mate.id}: local server name and model folder`)
  }
})

test('registry: the brand mate owns the brand colour; every other mate a hue in the mate range, clear of the fallbacks', () => {
  assert.ok(isMateId(BRAND_MATE_ID))
  assert.deepEqual(MATES.filter(mate => mate.color === 'brand').map(mate => mate.id), [BRAND_MATE_ID])
  assert.equal(capsuleJarTheme(BRAND_MATE_ID), CHAERIN_JAR_THEME)
  for (const mate of MATES) {
    if (mate.color === 'brand') continue
    const { hue } = mate.color
    assert.ok(hue >= MATE_HUE_RANGE.min && hue <= MATE_HUE_RANGE.max, `${mate.id}: hue ${hue}`)
    assert.ok(!(MATE_FALLBACK_HUES as readonly number[]).includes(hue), `${mate.id}: not a fallback hue`)
    assert.deepEqual(capsuleJarTheme(mate.id), mateThemeFromHue(hue))
  }
})

test('registry: every mate has its asset files (stills, record stills, tap voices, world backgrounds)', () => {
  for (const mate of MATES) {
    for (const kind of ['card', 'hero', 'avatar', 'full']) {
      assert.ok(exists(`../src/assets/characters/${mate.stills}/${mate.stills}-${kind}.webp`), `${mate.id}: ${mate.stills}-${kind}.webp`)
    }
    for (const face of ['laugh', 'happy']) assert.ok(exists(`../src/assets/characters/${mate.stills}/record/${face}.webp`), `${mate.id}: record/${face}.webp`)
    for (let scene = 1; scene <= 5; scene++) {
      for (let index = 0; index < 7; index++) {
        const reaction = new MateTap(() => index / 7).tap(mate.id, scene, false, 0)
        assert.ok(reaction?.audio, `${mate.id}: tap lines EP0${scene}`)
        assert.ok(exists(`../public${reaction.audio}`), reaction.audio)
      }
    }
    for (const world of sampleMateWorlds(mate.id)) {
      for (const url of [world.backgroundUrl, world.backgroundPortraitUrl]) assert.ok(url && existsSync(new URL(url)), `${mate.id}: EP.${world.episode} background`)
    }
  }
})

test('registry: every screen reads the registry (catalogue, lines, record voice, local mock, local model mount)', () => {
  assert.deepEqual(launchMates.map(mate => mate.id), MATES.map(mate => mate.id))
  const mounted = (() => {
    const used: string[] = []
    const plugin = localAssetsPlugin() as unknown as { configureServer: (server: unknown) => void }
    plugin.configureServer({ middlewares: { use: (prefix: string) => used.push(prefix) } })
    return used
  })()
  for (const mate of MATES) {
    assert.deepEqual(mateProfile(mate.id), { id: mate.id, ...mate.profile })
    assert.equal(mateHandwriting(mate.id), mate.profile.handwriting)
    for (const name of mate.serverNames) assert.equal(launchMateId({ name }), mate.id, name)
    assert.equal(MATE_LINES[mate.id], mate.lines)
    assert.equal(voiceFor(mate.id).id, mate.id, `${mate.id}: its own record comment voice`)
    const local = localMate(mate.local.characterId)
    assert.equal(local.mateId, mate.id)
    assert.equal(local.name, mate.local.serverName)
    assert.equal(launchMateId({ name: local.name }), mate.id, 'the mock server name maps back to the mate')
    assert.equal(local.reply, mate.lines[mate.local.replyLine])
    assert.equal(local.closingLine, mate.lines[mate.local.closingLine])
    assert.equal(LOCAL_V2_MODELS[mate.id].modelJsonUrl, `/__local-assets/${mate.local.modelFolder}/model/model.json`)
    assert.ok(mounted.includes(`/__local-assets/${mate.local.modelFolder}`), `${mate.id}: local model mounted`)
  }
  assert.equal(LOCAL_MATES.length, MATES.length)
  // The local mock's server shape round-trips through the catalogue mapping.
  const home = { mates: LOCAL_MATES.map(mate => ({ id: mate.characterId, name: mate.name })) } as Parameters<typeof availableMates>[0]
  assert.deepEqual(availableMates(home).map(mate => mate.id), MATES.map(mate => mate.id))
})

test('registry: unknown and new server mates fall back as before', () => {
  for (const id of ['someone-new', '말포이', '1', '', undefined]) {
    assert.equal(mateConfig(id), undefined)
    assert.equal(isMateId(id), false)
    assert.equal(mateProfile(id), undefined)
    assert.equal(mateHandwriting(id), undefined, 'the normal font')
    assert.equal(mateLine(id, 'greet'), null, 'no bubble')
    assert.equal(voiceFor(id), chaerinVoice, 'the shared friendly voice')
    assert.deepEqual(sampleMateWorlds(id ?? ''), [], 'no sample worlds')
  }
  for (const key of ['toString', 'constructor', '__proto__']) {
    assert.equal(mateConfig(key), undefined, key)
    assert.equal(voiceFor(key), chaerinVoice, key)
  }
  assert.equal(launchMateId({ id: 1, name: '말포이' }), undefined, 'a non-launch server mate maps to no mate (never 채린)')
  assert.deepEqual(availableMates({ mates: [{ id: 1, name: '말포이' }] } as Parameters<typeof availableMates>[0]), [])
  assert.deepEqual(new MateTap().tap('someone-new', 1, false, 0), { face: 'happy', line: '응?', audio: null })
  assert.equal(localMate(424242).mateId, BRAND_MATE_ID, 'mock data saved before a mate existed')
  const theme = capsuleJarTheme('someone-new', '누군가')
  assert.ok(MATE_FALLBACK_HUES.some(hue => JSON.stringify(mateThemeFromHue(hue)) === JSON.stringify(theme)), 'a fallback hue colour')
})

test('registry: the module stays dependency-free (types only), so tests and every screen can read it', () => {
  const source = readFileSync(new URL('../src/features/mates/mate-registry.ts', import.meta.url), 'utf8')
  const imports = source.match(/^import .*$/gm) ?? []
  assert.ok(imports.every(line => line.startsWith('import type ')), imports.join('\n'))
})

test('registry: world window figure placement — 채린 keeps the default, 서도현 (waist-up images) is sunk below the frame foot', () => {
  assert.deepEqual(worldFigurePlacement('chaerin', 'outfit'), DEFAULT_WORLD_FIGURE)
  assert.deepEqual(worldFigurePlacement('chaerin', 'still'), DEFAULT_WORLD_FIGURE)
  assert.deepEqual(worldFigurePlacement('unknown', 'outfit'), DEFAULT_WORLD_FIGURE)
  assert.deepEqual(worldFigurePlacement(undefined, 'still'), DEFAULT_WORLD_FIGURE)
  for (const kind of ['outfit', 'still'] as const) {
    const { height, bottom } = worldFigurePlacement('dohyun', kind)
    // His jacket hem ends ~80% down the picture: with the picture's top at 100 - height - bottom, that hem must lie below the frame (100).
    const top = 100 - height - bottom
    assert.ok(top + height * 0.8 > 100, `dohyun ${kind}: the cut edge is outside the frame`)
    assert.ok(top >= 0, `dohyun ${kind}: the head is not cut by the frame's top`)
  }
})
