import assert from 'node:assert/strict'
import test from 'node:test'
import { preloadWorldImage, preloadWorlds, worldImageReady, worldImageUrls } from '../src/features/mates/world-image-cache.ts'

test('worldImageUrls: 카드가 쓰는 배경만, 중복 없이', () => {
  assert.deepEqual(
    worldImageUrls([
      { episode: 1, backgroundUrl: '/a.webp', backgroundPortraitUrl: '/a-p.webp', outfitPreviewUrl: '/o.webp' },
      { episode: 2 },
      { episode: 3, backgroundUrl: '/a.webp' },
      { episode: 4, backgroundUrl: '/b.webp' },
    ]),
    ['/a.webp', '/b.webp'],
  )
  assert.deepEqual(worldImageUrls(null), [])
  assert.deepEqual(worldImageUrls(undefined), [])
})

test('world image cache: 브라우저 밖에서는 실패로 끝나고 던지지 않는다 (준비됨으로 기록하지 않음)', async () => {
  assert.equal(worldImageReady('/x.webp'), false)
  assert.equal(worldImageReady(undefined), false)
  assert.equal(await preloadWorldImage('/x.webp'), false)
  assert.equal(worldImageReady('/x.webp'), false)
  assert.doesNotThrow(() => preloadWorlds([{ episode: 1, backgroundUrl: '/y.webp' }]))
})
