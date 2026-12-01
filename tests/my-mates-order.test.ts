import assert from 'node:assert/strict'
import test from 'node:test'
import { closenessOf, mostCloseFirst } from '../src/features/mates/my-mates-source.ts'

type View = Parameters<typeof closenessOf>[0]
const view = (stage: number | undefined, seconds: number, last: number | null, stageName?: string): View => ({
  relation: stage === undefined && !stageName ? null : { stage, stageName },
  totalConnectedSeconds: seconds,
  lastConnectedAt: last,
})
const order = (views: Record<string, View>) => mostCloseFirst(Object.keys(views), (id) => views[id])

test('내 메이트 순서: 친밀도 단계가 높은 쪽이 먼저(더 최근에 연결했어도)', () => {
  assert.deepEqual(order({ a: view(2, 99999, 900), b: view(4, 10, 100) }), ['b', 'a'])
})

test('같은 단계면 누적 함께한 시간이 많은 쪽이 먼저', () => {
  assert.deepEqual(order({ a: view(3, 3600, 900), b: view(3, 7200, 100) }), ['b', 'a'])
})

test('단계와 누적 시간이 같으면 최근 연결이 먼저', () => {
  assert.deepEqual(order({ a: view(3, 3600, 100), b: view(3, 3600, 900) }), ['b', 'a'])
})

test('모두 같으면 원래(카탈로그) 순서를 지킨다', () => {
  assert.deepEqual(order({ a: view(1, 0, null), b: view(1, 0, null), c: view(1, 0, null) }), ['a', 'b', 'c'])
})

test('서버 기록이 없는 메이트(만난 적 없음)는 맨 뒤', () => {
  assert.deepEqual(order({ a: undefined, b: view(1, 60, 5) }), ['b', 'a'])
})

test('단계 번호 없이 이름만 와도 표로 단계를 읽는다', () => {
  assert.equal(closenessOf(view(undefined, 0, null, '친한 친구')).stage, 4)
  assert.deepEqual(order({ a: view(3, 0, null), b: view(undefined, 0, null, '친한 친구') }), ['b', 'a'])
})
