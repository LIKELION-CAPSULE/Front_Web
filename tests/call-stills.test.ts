import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { CHAERIN_V2_RENDERS } from '../src/features/mate-render/aliving-view.ts'
import { lookupCallStill, lookupRecordStill, type CallStillFiles } from '../src/features/mates/call-still-lookup.ts'
import { CALL_OUTFIT_PREFIX, recallCallOutfit, recordOutfitCode, rememberCallOutfit } from '../src/features/mates/call-outfit.ts'
import { connectionOutfitCode } from '../src/features/backend/adapters.ts'
import { MATES } from '../src/features/mates/mate-registry.ts'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

/** Canvas size of a WebP with alpha (VP8X). */
function webpSize(path: string): [number, number] {
  const bytes = readFileSync(new URL(path, import.meta.url))
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', path)
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', path)
  assert.equal(bytes.toString('ascii', 12, 16), 'VP8X', `${path} keeps its transparent background`)
  return [1 + bytes.readUIntLE(24, 3), 1 + bytes.readUIntLE(27, 3)]
}

const root = '../../assets/characters/'
const files: CallStillFiles = {
  root,
  stills: {
    [`${root}chaerin-v2/call/default.webp`]: '/default.webp',
    [`${root}chaerin-v2/call/oc4ad1.webp`]: '/oc4ad1.webp',
  },
  manifests: {
    [`${root}chaerin-v2/call/call.json`]: {
      outfits: [
        { name: 'default', label: 'school_uniform' },
        { name: 'oc4ad1', label: '네이비 가디건' },
        // Listed by the model but not rendered: falls back.
        { name: 'o3ad7a5', label: 'gym_uniform' },
      ],
    },
  },
}

test('callStillFor: the outfit the live model wears, else the default outfit, else the fallback', () => {
  // The server's code is the model's outfit label (outfit.ts `outfitNameFor`, as the renderer matches it).
  assert.equal(lookupCallStill(files, 'chaerin', '네이비 가디건', '/card.webp'), '/oc4ad1.webp')
  // No outfit (null, or a response without one), or a code the model does not have: the model wears `default`.
  assert.equal(lookupCallStill(files, 'chaerin', null, '/card.webp'), '/default.webp')
  assert.equal(lookupCallStill(files, 'chaerin', undefined, '/card.webp'), '/default.webp')
  assert.equal(lookupCallStill(files, 'chaerin', 'NO_SUCH_OUTFIT', '/card.webp'), '/default.webp')
  // An outfit the model lists but no still was rendered for: the fallback (the card still).
  assert.equal(lookupCallStill(files, 'chaerin', 'gym_uniform', '/card.webp'), '/card.webp')
  // A mate without call stills (서도현: his model has no outfits), an unknown mate, no mate: the fallback.
  assert.equal(lookupCallStill(files, 'dohyun', 'gym_uniform', '/seojin-card.webp'), '/seojin-card.webp')
  assert.equal(lookupCallStill(files, 'nobody', null, '/server.webp'), '/server.webp')
  assert.equal(lookupCallStill(files, undefined, null, undefined), undefined)
  // A broken manifest never throws.
  const broken: CallStillFiles = { ...files, manifests: { [`${root}chaerin-v2/call/call.json`]: { outfits: 'x' as never } } }
  assert.equal(lookupCallStill(broken, 'chaerin', '네이비 가디건', '/card.webp'), '/default.webp')
})

test('call stills: every rendered outfit is a card-view still (same size as the card still, transparent)', () => {
  const card = CHAERIN_V2_RENDERS.card.size
  let rendered = 0
  for (const dir of MATES.map(mate => mate.stills)) {
    const manifestPath = `../src/assets/characters/${dir}/call/call.json`
    if (!existsSync(new URL(manifestPath, import.meta.url))) continue
    const manifest = JSON.parse(read(manifestPath)) as { size: unknown; outfits: { name: string; label: string }[] }
    assert.deepEqual(manifest.size, [card.width * 2, card.height * 2])
    assert.ok(manifest.outfits.some(outfit => outfit.name === 'default'), `${dir}: the default outfit has a still`)
    for (const { name } of manifest.outfits) {
      assert.deepEqual(webpSize(`../src/assets/characters/${dir}/call/${name}.webp`), [card.width * 2, card.height * 2])
      rendered++
    }
  }
  assert.ok(rendered > 0)
  // The module reads the same folder layout the lookup expects.
  const module = read('../src/features/mates/call-stills.ts')
  assert.match(module, /root: '\.\.\/\.\.\/assets\/characters\/'/)
  assert.match(module, /'\.\.\/\.\.\/assets\/characters\/\*\/call\/\*\.webp', \{ eager: true, import: 'default', query: '\?url' \}/)
})

test('call screen: while the model is in 미니 모드, the main window still wears the connection outfit', () => {
  const page = read('../src/pages/ConnectionPage.tsx')
  assert.match(page, /outfit: connectionOutfitCode\(visuals\) \?\? null/)
  assert.match(page, /const callStill = callStillFor\(mate\.id, scene\?\.outfit, matePortrait\(mate\.id, mate\.image\)\)/)
  assert.match(page, /\{pip\.window && <img key=\{stillBounce\} data-bounce=\{stillBounce > 0 \|\| undefined\} src=\{callStill\} width=\{800\} height=\{600\} alt="" className="connection-mate-fallback-img" \/>\}/)
  assert.doesNotMatch(page, /src=\{matePortrait\(mate\.id, mate\.image\)\} width=\{800\}/)
  // The degraded still (the model broke mid-call) wears it too.
  const provider = read('../src/features/demo/DemoProvider.tsx')
  assert.match(provider, /stillImage: callStillFor\(active\.mateId, outfit, matePortrait\(/)
})

test('record stills: the call outfit with the record face, else the default outfit’s', () => {
  const record: CallStillFiles = {
    root,
    stills: {
      [`${root}chaerin-v2/record/laugh.webp`]: '/laugh.webp',
      [`${root}chaerin-v2/record/o3ad7a5/laugh.webp`]: '/gym-laugh.webp',
    },
    manifests: { [`${root}chaerin-v2/record/record.json`]: { outfits: [{ name: 'o3ad7a5', label: 'gym_uniform' }] } },
  }
  assert.equal(lookupRecordStill(record, 'chaerin', 'laugh', 'gym_uniform'), '/gym-laugh.webp')
  assert.equal(lookupRecordStill(record, 'chaerin', 'laugh', null), '/laugh.webp')
  assert.equal(lookupRecordStill(record, 'chaerin', 'laugh', 'school_uniform'), '/laugh.webp')
  // An outfit no episode wears has no stills of its own.
  assert.equal(lookupRecordStill(record, 'chaerin', 'laugh', '네이비 가디건'), '/laugh.webp')
  assert.equal(lookupRecordStill(record, 'chaerin', 'happy', 'gym_uniform'), undefined)
  assert.equal(lookupRecordStill(record, 'nobody', 'laugh', 'gym_uniform'), undefined)
})

test('outfit stills on disk: the call and record sets are the same episode outfits, each with every record face', () => {
  for (const dir of MATES.map(mate => mate.stills)) {
    const callPath = `../src/assets/characters/${dir}/call/call.json`
    if (!existsSync(new URL(callPath, import.meta.url))) continue
    const call = JSON.parse(read(callPath)) as { outfits: { name: string; label: string }[] }
    const record = JSON.parse(read(`../src/assets/characters/${dir}/record/record.json`)) as { outfits: { name: string; label: string }[]; faces: Record<string, string> }
    assert.deepEqual(record.outfits, call.outfits.filter(outfit => outfit.name !== 'default'))
    const hero = CHAERIN_V2_RENDERS.hero.size
    for (const { name } of record.outfits) {
      for (const face of Object.values(record.faces)) {
        assert.deepEqual(webpSize(`../src/assets/characters/${dir}/record/${name}/${face}.webp`), [hero.width * 2, hero.height * 2])
      }
    }
  }
})

test('call outfit memory: kept per connection in the tab, the server’s 22 · 23 value first', () => {
  const values = new Map<string, string>()
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
  }
  rememberCallOutfit('31', ' gym_uniform ', storage)
  assert.equal(values.get(`${CALL_OUTFIT_PREFIX}31`), 'gym_uniform')
  assert.equal(recallCallOutfit('31', storage), 'gym_uniform')
  assert.equal(recordOutfitCode(undefined, '31', storage), 'gym_uniform')
  // The server's own value wins, its null (the default) included.
  assert.equal(recordOutfitCode('home_wear', '31', storage), 'home_wear')
  assert.equal(recordOutfitCode(null, '31', storage), null)
  // Another connection, or a later record in a fresh tab: the default.
  assert.equal(recordOutfitCode(undefined, '32', storage), null)
  // The default outfit forgets an earlier one; storage failures never throw.
  rememberCallOutfit('31', null, storage)
  assert.equal(recallCallOutfit('31', storage), undefined)
  const broken = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') }, removeItem: () => { throw new Error('blocked') } }
  assert.doesNotThrow(() => rememberCallOutfit('31', 'gym_uniform', broken))
  assert.equal(recordOutfitCode(undefined, '31', broken), null)
  // 22 · 23 read like 16 · 17 (absent → undefined, so the tab's memory is used).
  assert.equal(connectionOutfitCode({}), undefined)
  assert.equal(connectionOutfitCode({ outfit: null }), null)
  assert.equal(connectionOutfitCode({ outfit: { code: 'gym_uniform' } }), 'gym_uniform')
  // Withdrawal clears it with the other call leftovers.
  assert.match(read('../src/features/auth/account-storage.ts'), /'capsule-call-outfit:'/)
})

test('previews: a warm renderer never carries the record’s outfit to another screen', () => {
  const hook = read('../src/features/mate-render/use-aliving-preview.ts')
  assert.match(hook, /if \(wear !== null \|\| \(renderer\.outfitCode\(\) \?\? null\) !== null\) renderer\.setOutfit\(wear, warm \? 0 : undefined\)/)
  const page = read('../src/pages/ConnectionRecordPage.tsx')
  assert.match(page, /const outfit = recordOutfitCode\(connectionOutfitCode\(report\), String\(record\.id\)\)/)
  assert.match(read('../src/features/demo/DemoProvider.tsx'), /if \(outfit !== undefined\) rememberCallOutfit\(active\.id, outfit\)/)
})
