import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { CALL_TAP_PREFIX, recallCallTapCount, rememberCallTap } from '../src/features/mates/call-tap-count.ts'
import { removeTabAccountState } from '../src/features/auth/account-storage.ts'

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
  assert.match(record, /tapCount: tapCount \|\| undefined/)
  const card = readFileSync(new URL('../src/features/reports/components/CapsuleRecordCard.tsx', import.meta.url), 'utf8')
  assert.match(card, /stats\.tapCount !== undefined && stats\.tapCount > 0/)
})
