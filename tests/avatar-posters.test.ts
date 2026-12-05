import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { findAvatarPoster, sameModel, type AvatarPosterManifest } from '../src/features/profile/avatar-poster-match.ts'
import { localAvatarItems } from '../src/features/local-demo/local-avatars.ts'
import { AVATAR_POSTER_HOLD_MS } from '../src/features/profile/avatar-preview-state.ts'

const postersDir = new URL('../src/assets/avatars/posters/', import.meta.url)
const manifest = JSON.parse(readFileSync(new URL('posters.json', postersDir), 'utf8')) as AvatarPosterManifest

/** Canvas size of a WebP (VP8X: posters keep alpha). */
function webpSize(file: URL): [number, number] {
  const bytes = readFileSync(file)
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF')
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP')
  assert.equal(bytes.toString('ascii', 12, 16), 'VP8X', 'a poster has an alpha channel')
  const width = 1 + bytes.readUIntLE(24, 3)
  const height = 1 + bytes.readUIntLE(27, 3)
  return [width, height]
}

test('a model is recognised by its whole bucket path, on a folder boundary, from any host', () => {
  assert.ok(sameModel('https://belbmclzeenlntgpekww.supabase.co/storage/v1/object/public/live2d-model/haru/v1/Haru.model3.json', 'haru/v1/Haru.model3.json'))
  assert.ok(sameModel('https://cdn.example/m/haru/v1/Haru.model3.json?v=3#x', 'haru/v1/Haru.model3.json'))
  assert.ok(sameModel('/local-assets/prod-avatars/haru/v1/Haru.model3.json', 'haru/v1/Haru.model3.json'))
  assert.ok(!sameModel('https://cdn.example/haru/v2/Haru.model3.json', 'haru/v1/Haru.model3.json'), 'another model version')
  assert.ok(!sameModel('https://cdn.example/xharu/v1/Haru.model3.json', 'haru/v1/Haru.model3.json'), 'not on a folder boundary')
  assert.ok(!sameModel('/__local-assets/avatars/haru_greeter_ja/runtime/haru_greeter_t05.model3.json', 'haru/v1/Haru.model3.json'))
})

const PRODUCTION = 'https://belbmclzeenlntgpekww.supabase.co/storage/v1/object/public/live2d-model/'

test('a poster is used only for the same model with the same framing', () => {
  const sample: AvatarPosterManifest = { size: [1280, 1600], avatars: [{ key: 'hiyori', avatarId: 2, model: 'hiyori/v1/hiyori_pro_t11.model3.json', scale: 1, offsetX: 0, offsetY: 0 }] }
  const model = { modelJsonUrl: `${PRODUCTION}hiyori/v1/hiyori_pro_t11.model3.json`, scale: 1, offsetX: 0, offsetY: 0 }
  assert.equal(findAvatarPoster(model, sample)?.key, 'hiyori')
  assert.equal(findAvatarPoster({ ...model, format: 'CUBISM' }, sample)?.key, 'hiyori')
  assert.equal(findAvatarPoster({ modelJsonUrl: model.modelJsonUrl }, sample)?.key, 'hiyori', 'missing framing reads as the stage defaults (scale 1, offsets 0)')
  assert.equal(findAvatarPoster({ ...model, scale: 2.35 }, sample), null, 'other framing: the thumbnail instead')
  assert.equal(findAvatarPoster({ ...model, offsetY: 60 }, sample), null)
  assert.equal(findAvatarPoster({ ...model, format: 'ALIVING2D_V2' }, sample), null)
  assert.equal(findAvatarPoster({ modelJsonUrl: `${PRODUCTION}other/v1/other.model3.json`, scale: 1 }, sample), null, 'an avatar without a poster')
  assert.equal(findAvatarPoster(undefined, sample), null)
})

test('the production Chitose poster matches its model and framing, and rejects changes', () => {
  const model = { modelJsonUrl: `${PRODUCTION}chitose/v1/chitose.model3.json`, scale: 1, offsetX: 0, offsetY: 0 }
  assert.equal(findAvatarPoster(model, manifest)?.key, 'chitose')
  assert.equal(findAvatarPoster({ modelJsonUrl: model.modelJsonUrl }, manifest)?.key, 'chitose')
  assert.equal(findAvatarPoster({ ...model, scale: 1.1 }, manifest), null)
  assert.equal(findAvatarPoster({ ...model, offsetX: 10 }, manifest), null)
  assert.equal(findAvatarPoster({ ...model, offsetY: 10 }, manifest), null)
  assert.equal(findAvatarPoster({ ...model, modelJsonUrl: `${PRODUCTION}chitose/v2/chitose.model3.json` }, manifest), null)
})

test('the committed posters: production haru, hiyori and chitose only (1x and 2x, 4:5, transparent); none for the local samples', () => {
  assert.deepEqual(manifest.size, [1280, 1600])
  assert.deepEqual(manifest.avatars.map(entry => [entry.avatarId, entry.key, entry.model, entry.scale, entry.offsetX, entry.offsetY]), [
    [1, 'haru', 'haru/v1/Haru.model3.json', 1, 0, 0],
    [2, 'hiyori', 'hiyori/v1/hiyori_pro_t11.model3.json', 1, 0, 0],
    [4, 'chitose', 'chitose/v1/chitose.model3.json', 1, 0, 0],
  ])
  for (const entry of manifest.avatars) {
    assert.equal(findAvatarPoster({ modelJsonUrl: `${PRODUCTION}${entry.model}`, scale: 1, offsetX: 0, offsetY: 0, format: 'CUBISM' }, manifest)?.key, entry.key)
    assert.deepEqual(webpSize(new URL(`${entry.key}@2x.webp`, postersDir)), manifest.size)
    assert.deepEqual(webpSize(new URL(`${entry.key}.webp`, postersDir)), [manifest.size[0] / 2, manifest.size[1] / 2])
  }
  const files = readdirSync(postersDir).filter(name => name.endsWith('.webp')).sort()
  assert.deepEqual(files, ['chitose.webp', 'chitose@2x.webp', 'haru.webp', 'haru@2x.webp', 'hiyori.webp', 'hiyori@2x.webp'], 'no other picture (local samples) in the repository')
  for (const item of localAvatarItems()) assert.equal(findAvatarPoster(item.model, manifest), null, `${item.name}: a local sample, not the production model`)
})

test('the model holds the poster’s frame until it is fully over it (160 ms fade, avatar-dial.css)', () => {
  const css = readFileSync(new URL('../src/features/profile/components/avatar-dial.css', import.meta.url), 'utf8')
  assert.match(css, /animation-duration: 160ms/)
  assert.match(css, /\[data-poster\] \{ transition: opacity 40ms linear 170ms; \}/)
  assert.ok(AVATAR_POSTER_HOLD_MS >= 170 + 40, 'the poster is gone before the model moves')
})
