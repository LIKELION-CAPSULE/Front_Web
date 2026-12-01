import assert from 'node:assert/strict'
import test from 'node:test'
import { preloadWorldImage, preloadWorldScene, preloadWorlds, worldImageReady, worldImageUrls, worldSceneUrls } from '../src/features/mates/world-image-cache.ts'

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

test('worldSceneUrls: 세계관 창이 함께 보여 줄 그림은 배경과 메이트 그림(의상 컷, 없으면 메이트 컷), 중복 없이', () => {
  assert.deepEqual(
    worldSceneUrls({ backgroundUrl: '/bg.webp', outfitPreviewUrl: '/outfit.webp' }, '/mate-full.webp'),
    ['/bg.webp', '/outfit.webp'],
  )
  assert.deepEqual(worldSceneUrls({ backgroundUrl: '/bg.webp' }, '/mate-full.webp'), ['/bg.webp', '/mate-full.webp'])
  assert.deepEqual(worldSceneUrls({ backgroundUrl: '/same.webp' }, '/same.webp'), ['/same.webp'])
  assert.deepEqual(worldSceneUrls({}), [])
})

test('preloadWorldScene: 그림이 없어도, 하나라도 못 받아도 기다리지 않고 끝난다', async () => {
  await assert.doesNotReject(preloadWorldScene([]))
  // Node has no Image: every picture "fails" at once; the scene still settles (never rejects, never hangs).
  await assert.doesNotReject(preloadWorldScene(['/a.webp', '/b.webp']))
})
