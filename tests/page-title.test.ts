// Browser tab titles: 「CAPSULE · 화면」, with the mate's name on 메이트 상세 and 연결 once /home knows the mate.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pageTitle, titledMateId } from '../src/app/page-title.ts'

test('/login keeps index.html\'s title, so the first screen does not change title after loading', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  assert.equal(pageTitle('/login'), html.match(/<title>([^<]+)<\/title>/)![1])
  assert.equal(pageTitle('/login'), 'CAPSULE · 나만의 AI 메이트')
})

test('메이트 상세 and 연결 name the mate (과/와 by the last letter); before /home they keep the generic title', () => {
  assert.equal(pageTitle('/mates/chaerin', '채린'), 'CAPSULE · 채린')
  assert.equal(pageTitle('/mates/dohyun', '서도현'), 'CAPSULE · 서도현')
  assert.equal(pageTitle('/connect/chaerin', '채린'), 'CAPSULE · 채린과 연결 중')
  assert.equal(pageTitle('/connect/dohyun', '서도현'), 'CAPSULE · 서도현과 연결 중')
  assert.equal(pageTitle('/connect/x', '하루'), 'CAPSULE · 하루와 연결 중')
  assert.equal(pageTitle('/mates/chaerin'), 'CAPSULE · 메이트')
  assert.equal(pageTitle('/connect/chaerin'), 'CAPSULE · 연결')
})

test('other screens ignore a mate name: 내 메이트, the record after hanging up, unknown paths', () => {
  assert.equal(titledMateId('/mates/me'), undefined)
  assert.equal(pageTitle('/mates/me', '채린'), 'CAPSULE · 내 메이트')
  assert.equal(pageTitle('/connections/9', '채린'), 'CAPSULE · 연결 기록')
  assert.equal(pageTitle('/', '채린'), 'CAPSULE · 홈')
  assert.equal(pageTitle('/no-such-page'), 'CAPSULE · 페이지를 찾을 수 없어요')
  assert.equal(titledMateId('/connect/chaerin'), 'chaerin')
  assert.equal(titledMateId('/mates/dohyun'), 'dohyun')
})
