import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, readFileSync } from 'node:fs'
import { claimClosingAudio, closingAudioUrl, createClosingAutoplay, CLOSING_AUDIO_PREFIX, shouldPlayClosingAudio } from '../src/features/mates/closing-audio.ts'
import { reportClosingLineAudioUrl } from '../src/features/backend/adapters.ts'
import { ENGINE_SOURCES } from '../src/features/mate-render/mate-source.ts'
import { SampleAudioPlayer } from '../src/features/mates/sample-audio.ts'
import { removeTabAccountState } from '../src/features/auth/account-storage.ts'
import { LocalBetaStore, LOCAL_MATES } from '../src/features/local-demo/store.ts'
import { withoutGlobalSessionStorage } from './support/no-global-session-storage.ts'

const options = { pageOrigin: 'https://capsule.example', apiBaseUrl: 'https://api.capsule.example', sources: ENGINE_SOURCES }
const cdn = `${ENGINE_SOURCES[0].origin}/storage/v1/object/public/voice/voice/closing/chaerin/3.mp3`

function memory() {
  const values = new Map<string, string>()
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
    key: (index: number) => [...values.keys()][index] ?? null,
    get length() { return values.size },
  }
}

test('22 · 23 closingLineAudioUrl: the CDN mp3, the API origin and this origin pass; null, missing or foreign is none', () => {
  assert.equal(closingAudioUrl(cdn, options), cdn)
  assert.equal(reportClosingLineAudioUrl({ closingLineAudioUrl: cdn }, options), cdn)
  assert.equal(closingAudioUrl('https://api.capsule.example/voice/closing/chaerin/1.mp3', options), 'https://api.capsule.example/voice/closing/chaerin/1.mp3')
  assert.equal(closingAudioUrl('/voice/tap/chaerin/EP01-1.mp3', options), 'https://capsule.example/voice/tap/chaerin/EP01-1.mp3', 'a path is this origin\'s')
  assert.equal(closingAudioUrl('/voice/tap/chaerin/EP01-1.mp3', { pageOrigin: 'http://localhost:3000' }), 'http://localhost:3000/voice/tap/chaerin/EP01-1.mp3', 'dev, same origin')
  assert.equal(closingAudioUrl(`${cdn}?v=2`, options), `${cdn}?v=2`)
  for (const bad of [
    null, undefined, '', '  ', 42, {}, 'not a url',
    'http://api.capsule.example/voice/a.mp3', // not https (a foreign origin)
    `${ENGINE_SOURCES[0].origin.replace('https', 'http')}/voice/a.mp3`,
    'https://evil.example/voice/closing/chaerin/1.mp3', // a host nobody allowed
    `https://user:pass@${ENGINE_SOURCES[0].origin.slice(8)}/a.mp3`, // credentials
    '//evil.example/a.mp3', 'https:\\\\evil.example\\a.mp3', 'javascript:alert(1)', 'data:audio/mpeg;base64,AAAA', 'blob:https://capsule.example/x',
    `${ENGINE_SOURCES[0].origin}/a/%2e%2e/b.mp3`, `${ENGINE_SOURCES[0].origin}//a.mp3`,
    `${ENGINE_SOURCES[0].origin}/voice/closing/chaerin/1.wav`, // not an mp3
  ]) assert.equal(closingAudioUrl(bad, options), undefined, String(bad))
  assert.equal(reportClosingLineAudioUrl({ closingLineAudioUrl: null }, options), undefined)
  assert.equal(reportClosingLineAudioUrl({}, options), undefined, 'an older server')
  assert.equal(reportClosingLineAudioUrl(undefined, options), undefined)
  assert.equal(closingAudioUrl(cdn, {}), undefined, 'no allowlist: the CDN is not trusted')
})

test('재생 조건: 통화 직후 첫 진입 · 음성 켬 · 소리 있음 · URL 있음, 하나라도 빠지면 조용', () => {
  const ok = { fresh: true, url: cdn, voiceOn: true, volume: 80 }
  assert.equal(shouldPlayClosingAudio(ok), true)
  assert.equal(shouldPlayClosingAudio({ ...ok, fresh: false }), false, '다시 연 기록 · 내 기록 · 최근 캡슐')
  assert.equal(shouldPlayClosingAudio({ ...ok, voiceOn: false }), false, '메이트 음성 끔')
  assert.equal(shouldPlayClosingAudio({ ...ok, volume: 0 }), false, '볼륨 0')
  assert.equal(shouldPlayClosingAudio({ ...ok, url: undefined }), false, '문장이 달라 URL이 null')
})

test('한 번만: 첫 진입이 가져가고, 새로고침 · 다시 보기는 못 가져간다', () => {
  const storage = memory()
  assert.equal(claimClosingAudio('41', storage), true)
  assert.equal(claimClosingAudio('41', storage), false, 'reload: the hang-up entrance state is still there, the mark is not')
  assert.equal(claimClosingAudio('42', storage), true, 'another connection')
  assert.equal(claimClosingAudio(undefined, storage), false)
  assert.equal(withoutGlobalSessionStorage(() => claimClosingAudio('43', undefined)), false, 'no storage: silent')
  const broken = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
  assert.equal(claimClosingAudio('44', broken), false, 'never throws')
})

test('탈퇴하면 이 탭의 재생 표시도 지운다', () => {
  const storage = memory()
  claimClosingAudio('41', storage)
  storage.setItem('unrelated', 'x')
  removeTabAccountState(storage)
  assert.deepEqual([...storage.values.keys()], ['unrelated'])
  assert.ok(CLOSING_AUDIO_PREFIX.startsWith('capsule-call-'))
})

test('자동 재생이 막히면(NotAllowedError) 오류 없이 표시만 남긴다', async () => {
  const listeners = new Map<string, () => void>()
  const audio = (reject?: string) => ({
    play: async () => { if (reject) throw Object.assign(new Error(reject), { name: reject }) },
    pause() {}, load() {}, removeAttribute() {},
    addEventListener: (type: string, fn: () => void) => { listeners.set(type, fn) }, removeEventListener() {},
  })
  const blocked = new SampleAudioPlayer(() => audio('NotAllowedError') as never)
  await blocked.play('/a.mp3')
  assert.equal(blocked.autoplayBlocked, true)
  assert.equal(blocked.getSnapshot(), 'error')
  const broken = new SampleAudioPlayer(() => audio('NotSupportedError') as never)
  await broken.play('/a.mp3')
  assert.equal(broken.autoplayBlocked, false, 'a missing file is not an autoplay block: no button')
  const fine = new SampleAudioPlayer(() => audio() as never)
  await fine.play('/a.mp3')
  assert.equal(fine.getSnapshot(), 'playing')
  listeners.get('ended')?.()
  assert.equal(fine.getSnapshot(), 'idle', 'the mouth closes with the sound')
})

test('mock: 22 · 23 answer a closingLineAudioUrl that exists in public/ and passes the check', () => {
  for (const mate of LOCAL_MATES) {
    assert.ok(mate.closingLineAudioUrl.startsWith('/voice/'))
    assert.ok(existsSync(new URL(`../public${mate.closingLineAudioUrl}`, import.meta.url)), mate.closingLineAudioUrl)
    assert.equal(closingAudioUrl(mate.closingLineAudioUrl, { pageOrigin: 'http://localhost:3000' }), `http://localhost:3000${mate.closingLineAudioUrl}`)
  }
  assert.ok(LocalBetaStore, 'the store builds the report from LOCAL_MATES')
})

test('화면 연결: 통화 직후(hangup 진입)에서만 재생 · 입 · 「말하는 중」 · 해제', () => {
  const page = readFileSync(new URL('../src/pages/ConnectionRecordPage.tsx', import.meta.url), 'utf8')
  assert.match(page, /fresh: entrance === 'hangup'/)
  assert.match(page, /talking=\{closingVoice\.speaking\}/)
  assert.match(page, /onSettled=\{closingVoice\.onStageSettled\}/)
  assert.match(page, /quoteVoice=\{/)
  const hook = readFileSync(new URL('../src/features/mates/use-closing-line-audio.ts', import.meta.url), 'utf8')
  assert.match(hook, /return \(\) => player\.stop\(\)/, 'leaving the screen stops and releases the sound')
  assert.match(hook, /mateVoiceOn\(settings\)/)
  const preview = readFileSync(new URL('../src/features/mates/components/MatePreview.tsx', import.meta.url), 'utf8')
  assert.match(preview, /setTalking\?\.\(false\)/, 'the mouth closes when the voice ends')
})

test('auto-play: once per connection — a settings change (off → on, volume 0 → above 0) does not play it again', () => {
  const storage = memory()
  const gate = createClosingAutoplay(id => claimClosingAudio(id, storage))
  assert.equal(gate.start('41'), true, 'the first go plays')
  // 메이트 음성 off → on, volume 0 → positive: `go` goes false and true again on the same screen.
  assert.equal(gate.start('41'), false)
  assert.equal(gate.start('41'), false)
  // Another connection on the same screen is its own play.
  assert.equal(gate.start('42'), true)
  assert.equal(gate.start('42'), false)
})

test('auto-play: StrictMode (effect, release, effect again) plays once; a reload (new gate, mark kept) stays silent', () => {
  const storage = memory()
  const strict = createClosingAutoplay(id => claimClosingAudio(id, storage))
  assert.equal(strict.start('41'), true, 'first run')
  strict.release() // the rehearsal's cleanup stops the sound and releases the gate …
  assert.equal(strict.start('41'), true, '… so the second run plays (it is still the tab\'s claim, not a taken one)')
  assert.equal(strict.start('41'), false, 'and a later settings change does not')
  // After a real leave and a new screen of the same tab, the mark is taken: silent.
  assert.equal(createClosingAutoplay(id => claimClosingAudio(id, storage)).start('41'), false)
  // A claim that is refused (storage unusable) never plays, and is asked again next time.
  const refused = createClosingAutoplay(() => false)
  assert.equal(refused.start('9'), false)
  assert.equal(refused.start('9'), false)
})

test('auto-play: the hook plays through the gate (and the manual button is separate)', () => {
  const hook = readFileSync(new URL('../src/features/mates/use-closing-line-audio.ts', import.meta.url), 'utf8')
  assert.match(hook, /autoplay\.start\(connectionId\)/)
  assert.match(hook, /autoplay\.release\(\)/)
  assert.doesNotMatch(hook, /claimedFor/)
})
