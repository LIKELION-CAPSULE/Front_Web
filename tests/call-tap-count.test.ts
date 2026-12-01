import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { adoptServerCallTaps, CALL_TAP_PREFIX, MAX_CALL_TAPS, recallCallTapCount, rememberCallTap, resolveCallTapCount } from '../src/features/mates/call-tap-count.ts'
import { resumeTapCount } from '../src/features/backend/adapters.ts'
import { removeTabAccountState } from '../src/features/auth/account-storage.ts'
import { withoutGlobalSessionStorage } from './support/no-global-session-storage.ts'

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

test('쓰다듬기: 연결마다 센다', () => {
  const storage = memory()
  assert.equal(recallCallTapCount('41', storage), 0)
  assert.equal(rememberCallTap('41', storage), 1)
  assert.equal(rememberCallTap('41', storage), 2)
  assert.equal(rememberCallTap('42', storage), 1)
  assert.equal(recallCallTapCount('41', storage), 2)
  assert.equal(recallCallTapCount('42', storage), 1)
})

test('다른 탭 · 저장소 없음 · 깨진 값: 0(칩 없음), 던지지 않는다', () => {
  assert.equal(recallCallTapCount('41', memory()), 0, 'this tab saw no call')
  assert.equal(recallCallTapCount(undefined, memory()), 0)
  assert.equal(rememberCallTap(undefined, memory()), 0)
  const broken = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
  assert.equal(rememberCallTap('41', broken), 0)
  assert.equal(recallCallTapCount('41', broken), 0)
  const junk = memory()
  junk.setItem(`${CALL_TAP_PREFIX}41`, '-3')
  assert.equal(recallCallTapCount('41', junk), 0)
  junk.setItem(`${CALL_TAP_PREFIX}41`, 'abc')
  assert.equal(recallCallTapCount('41', junk), 0)
  assert.equal(rememberCallTap('41', junk), 1, 'a broken value restarts from zero')
})

test('탈퇴하면 이 탭의 쓰다듬기 횟수도 지운다', () => {
  const storage = memory()
  rememberCallTap('41', storage)
  storage.setItem('unrelated', 'x')
  removeTabAccountState(storage)
  assert.deepEqual([...storage.values.keys()], ['unrelated'])
})

test('통화 화면은 쓰다듬기에 반응했을 때 세고, 기록 화면은 0이면 칩을 숨긴다', () => {
  const page = readFileSync(new URL('../src/pages/ConnectionPage.tsx', import.meta.url), 'utf8')
  assert.match(page, /logEventLine\(active\?\.id, 'TAP', reaction\.line\)\s*\n\s*\/\/[^\n]*\n\s*rememberCallTap\(active\?\.id\)/)
  const record = readFileSync(new URL('../src/pages/ConnectionRecordPage.tsx', import.meta.url), 'utf8')
  assert.match(record, /resolveCallTapCount\(String\(record\.id\), reportTapCount\(report\)\)/)
  assert.match(record, /tapCount: tapCount \|\| undefined/)
  const card = readFileSync(new URL('../src/features/reports/components/CapsuleRecordCard.tsx', import.meta.url), 'utf8')
  assert.match(card, /stats\.tapCount !== undefined && stats\.tapCount > 0/)
})

test('기록 화면의 횟수: 서버 값 우선, 없거나 0이면 이 탭의 값, 둘 다 없으면 0(칩 없음)', () => {
  const storage = memory()
  rememberCallTap('41', storage); rememberCallTap('41', storage); rememberCallTap('41', storage)
  assert.equal(resolveCallTapCount('41', 12, storage), 12, 'the server total wins (another tab or device)')
  assert.equal(resolveCallTapCount('41', 2, storage), 2, 'the server value is the record, not a max')
  assert.equal(resolveCallTapCount('41', undefined, storage), 3, 'an older server has no field: this tab\'s count')
  assert.equal(resolveCallTapCount('41', 0, storage), 3, '0 from the server with a local count: the local one')
  assert.equal(resolveCallTapCount('42', undefined, storage), 0)
  assert.equal(resolveCallTapCount('42', 0, storage), 0)
  assert.equal(withoutGlobalSessionStorage(() => resolveCallTapCount('41', 5, undefined as never)), 5)
})

test('보내는 값은 서버 상한(100,000)을 넘지 않는다', () => {
  const storage = memory()
  storage.setItem(`${CALL_TAP_PREFIX}41`, '99999')
  assert.equal(rememberCallTap('41', storage), MAX_CALL_TAPS)
  assert.equal(rememberCallTap('41', storage), MAX_CALL_TAPS)
  storage.setItem(`${CALL_TAP_PREFIX}41`, '250000')
  assert.equal(recallCallTapCount('41', storage), MAX_CALL_TAPS)
})

test('21 heartbeat · 22 끊기 본문에 tapCount: 이 탭의 누적을 싣고, 0이면 생략한다', () => {
  const sync = readFileSync(new URL('../src/features/backend/use-session-sync.ts', import.meta.url), 'utf8')
  assert.match(sync, /const tapCount = recallCallTapCount\(current\.sessionId\)/)
  assert.match(sync, /\.\.\.\(tapCount > 0 \? \{ tapCount \} : \{\}\)/)
  // 21 sends `totals(current)` as is; 22 spreads `getSessionTotals(...)` (same getter) into the end body.
  assert.match(sync, /const body: HeartbeatRequest = totals\(current\)/)
  const provider = readFileSync(new URL('../src/features/demo/DemoProvider.tsx', import.meta.url), 'utf8')
  assert.match(provider, /const body: EndRequest = \{ \.\.\.\(options\.totals \?\? getSessionTotals\(current\)\)/)
})

test('이어하기(17): 시작값은 서버 값과 이 탭 값 중 큰 쪽 — 서버가 크면 거기서부터 센다', () => {
  const storage = memory()
  assert.equal(adoptServerCallTaps('41', 12, storage), 12, 'a reload with no local count: from the server total')
  assert.equal(recallCallTapCount('41', storage), 12)
  assert.equal(rememberCallTap('41', storage), 13, 'the next stroke continues from it')
  // This tab is ahead of what the server has seen (a heartbeat not yet sent): it keeps its own.
  rememberCallTap('42', storage); rememberCallTap('42', storage); rememberCallTap('42', storage)
  assert.equal(adoptServerCallTaps('42', 2, storage), 3)
  assert.equal(adoptServerCallTaps('42', 3, storage), 3)
  assert.equal(recallCallTapCount('42', storage), 3)
})

test('이어하기(17): 필드 없음 · 0 · 잘못된 값 · 상한 초과는 무시하고 던지지 않는다', () => {
  const storage = memory()
  rememberCallTap('41', storage)
  for (const bad of [undefined, 0, -1, 2.5, NaN, Infinity, MAX_CALL_TAPS + 1, '9' as never, null as never]) {
    assert.equal(adoptServerCallTaps('41', bad, storage), 1, String(bad))
  }
  assert.equal(recallCallTapCount('41', storage), 1)
  assert.equal(adoptServerCallTaps('43', undefined, storage), 0)
  assert.equal(adoptServerCallTaps('43', MAX_CALL_TAPS, storage), MAX_CALL_TAPS, 'the limit itself is valid')
  assert.equal(adoptServerCallTaps(undefined, 5, storage), 0)
  assert.equal(withoutGlobalSessionStorage(() => adoptServerCallTaps('44', 5, undefined as never)), 0, 'no storage: nothing to continue')
  const broken = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
  assert.equal(adoptServerCallTaps('45', 5, broken), 0)
})

test('17 tapCount 어댑터: 0~100,000 정수만, 아니면 없는 값', () => {
  assert.equal(resumeTapCount({ tapCount: 7 }), 7)
  assert.equal(resumeTapCount({ tapCount: 0 }), 0)
  assert.equal(resumeTapCount({ tapCount: MAX_CALL_TAPS }), MAX_CALL_TAPS)
  for (const bad of [undefined, null, -1, 1.5, NaN, MAX_CALL_TAPS + 1, '7', {}]) {
    assert.equal(resumeTapCount({ tapCount: bad as never }), undefined, String(bad))
  }
  assert.equal(resumeTapCount({}), undefined, 'an older server')
  assert.equal(resumeTapCount(undefined), undefined)
})

test('이어하기는 17 응답의 tapCount를 설치 직전에 받아들이고, mock 17도 그 값을 준다', () => {
  const provider = readFileSync(new URL('../src/features/demo/DemoProvider.tsx', import.meta.url), 'utf8')
  assert.match(provider, /if \(active\.initialTotals\) adoptServerCallTaps\(active\.id, adapt\.resumeTapCount\(dto as ResumeResponse\)\)/)
  const transport = readFileSync(new URL('../src/features/local-demo/transport.ts', import.meta.url), 'utf8')
  assert.match(transport, /operation === 'resume'[^]*?tapCount: active\.tapCount \?\? 0/)
})
