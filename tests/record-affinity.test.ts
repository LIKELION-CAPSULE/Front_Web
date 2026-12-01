import assert from 'node:assert/strict'
import test from 'node:test'
import { previewStagePair, recordAffinity, recordAffinityMotion, recordOpensStage } from '../src/features/reports/record-affinity.ts'
import { reportFirstMeet } from '../src/features/backend/adapters.ts'
import { worldOpenedAt } from '../src/features/mates/mate-worlds.ts'
import { readFileSync } from 'node:fs'

// 2026-12-01 feedback: 서도현's 22 came without `stageName` and with `stageProgress: 0` ("친밀도 ●다음 단계까지 58분 남음").
test('단계 이름이 없는 22: 표의 이름으로 채우고 진행률은 0으로 읽는다', () => {
  const view = recordAffinity({ stageBefore: 1, stageAfter: 1, nextStageSeconds: 3480, stageProgress: 0, creditedSeconds: 120, stageUp: false })
  assert.equal(view?.stage, 1)
  assert.equal(view?.stageName, '처음 만남')
  assert.equal(view?.progress, 0)
  assert.equal(view?.levelUp, false)
  assert.equal(view?.previousStageName, null)
})

test('단계 이름도 진행률도 없으면: 남은 시간으로 진행률을 구한다', () => {
  // 2단계(아는 사이) 1h→5h = 4h; 3h 남음 → 25%
  const view = recordAffinity({ stageAfter: 2, nextStageSeconds: 3 * 3600 })
  assert.equal(view?.stageName, '아는 사이')
  assert.equal(view?.progress, 0.25)
})

test('서버가 보낸 단계 이름은 그대로(표와 다른 「친한 사이」도)', () => {
  assert.equal(recordAffinity({ stageAfter: 2, stageName: '친한 사이', stageProgress: 40 })?.stageName, '친한 사이')
  assert.equal(recordAffinity({ stageAfter: 3, stageName: '친구', stageProgress: 40 })?.progress, 0.4)
})

test('릴레이션 없음 · 단계를 알 수 없음: null', () => {
  assert.equal(recordAffinity(null), null)
  assert.equal(recordAffinity(undefined), null)
  assert.equal(recordAffinity({ stageProgress: 10 })?.stageName, null)
})

test('단계 상승: 이전 단계 이름은 stageBefore의 표 이름', () => {
  const view = recordAffinity({ stageBefore: 2, stageAfter: 3, stageUp: true, stageProgress: 5, nextStageSeconds: 9.5 * 3600, creditedSeconds: 1800 })
  assert.equal(view?.levelUp, true)
  assert.equal(view?.stageName, '친구')
  assert.equal(view?.previousStageName, '아는 사이')
})

test('시작 값(같은 단계): 지금까지 쌓인 시간 − 이번에 인정된 시간', () => {
  // 3단계(친구) 5h→15h = 10h; 5h 남음 → 5h 쌓임(50%). 이번 1h 인정 → 시작 4h(40%).
  const view = recordAffinity({ stageBefore: 3, stageAfter: 3, stageProgress: 50, nextStageSeconds: 5 * 3600, creditedSeconds: 3600 })
  assert.equal(view?.progress, 0.5)
  assert.equal(view?.startProgress, 0.4)
  assert.deepEqual(recordAffinityMotion(view), { from: 0.4, passThrough: false, gain: '+10%' })
})

test('시작 값: 인정 시간이 없으면 움직임 없음', () => {
  const view = recordAffinity({ stageBefore: 3, stageAfter: 3, stageProgress: 50, nextStageSeconds: 5 * 3600, creditedSeconds: 0 })
  assert.equal(view?.startProgress, null)
  assert.equal(recordAffinityMotion(view), null)
})

test('시작 값: 이번 단계에 들어온 뒤 쌓인 시간보다 많이 인정돼도 0 아래로 가지 않는다', () => {
  const view = recordAffinity({ stageBefore: 3, stageAfter: 3, stageProgress: 5, nextStageSeconds: 9.5 * 3600, creditedSeconds: 3 * 3600 })
  assert.equal(view?.startProgress, 0)
})

test('1% 미만의 증가는 「+N분」으로', () => {
  // 5단계 직전 4단계(친한 친구) 15h→40h = 25h; 이번 3분 인정.
  const view = recordAffinity({ stageBefore: 4, stageAfter: 4, stageProgress: 20, nextStageSeconds: 20 * 3600, creditedSeconds: 180 })
  assert.equal(recordAffinityMotion(view)?.gain, '+3분')
})

test('단계 상승: 이전 단계 시작 값은 새 단계에 안 들어간 시간만큼 앞', () => {
  // 2단계(아는 사이) 4h 구간. 이번 1h 인정, 새 단계(3)에 이미 15분(900s) 들어옴 → 이전 단계에서 45분 = 2700s 사용 → 시작 = 1 − 2700/14400.
  const span3 = 10 * 3600
  const view = recordAffinity({
    stageBefore: 2, stageAfter: 3, stageUp: true, creditedSeconds: 3600,
    nextStageSeconds: span3 - 900, stageProgress: Math.floor(900 / span3 * 100),
  })
  assert.ok(view && view.startProgress !== null)
  assert.ok(Math.abs(view.startProgress - (1 - 2700 / (4 * 3600))) < 0.02, String(view.startProgress))
  const motion = recordAffinityMotion(view)
  assert.equal(motion?.passThrough, true)
  assert.equal(motion?.gain, '+60분')
})

test('최고 단계: 움직임 없음', () => {
  const view = recordAffinity({ stageBefore: 5, stageAfter: 5, stageProgress: 100, creditedSeconds: 1200 })
  assert.equal(view?.progress, 1)
  assert.equal(recordAffinityMotion(view), null)
})

// 2026-12-01 feedback 3: 「아는 사이 → ♥ 처음 만남」 (3분 26초, 다음 단계까지 55분, 「새 세계관이 열렸어요 · EP.01」).
test('첫 연결(1→1)은 단계 상승이 아니다: 일반 기록, 열린 세계관 없음', () => {
  const view = recordAffinity({ stageBefore: 1, stageAfter: 1, stageUp: false, creditedSeconds: 206, nextStageSeconds: 3300, stageProgress: 8 })
  assert.equal(view?.levelUp, false)
  assert.equal(view?.opensStage, null)
  assert.equal(view?.previousStageName, null)
})

test('처음 만남에 이른 응답(0→1 또는 stageUp만 true)도 단계 상승 카드가 아니다 — EP.01만 열린다', () => {
  for (const relation of [
    { stageBefore: 0, stageAfter: 1, stageUp: true, nextStageSeconds: 3300, stageProgress: 8 },
    { stageAfter: 1, stageUp: true, nextStageSeconds: 3300, stageProgress: 8 },
  ]) {
    const view = recordAffinity(relation)
    assert.equal(view?.levelUp, false)
    assert.equal(view?.opensStage, 1)
    assert.equal(view?.stageName, '처음 만남')
    assert.equal(view?.previousStageName, null)
  }
})

test('2단계 이상으로 오른 응답은 단계 상승이고 그 단계의 세계관이 열린다', () => {
  const view = recordAffinity({ stageBefore: 1, stageAfter: 2, stageUp: true, stageProgress: 5, nextStageSeconds: 4 * 3600 })
  assert.equal(view?.levelUp, true)
  assert.equal(view?.opensStage, 2)
  assert.equal(view?.previousStageName, '처음 만남')
})

test('DEV 「상승 카드 보기」 쌍: 거꾸로(아는 사이 → 처음 만남) 나오지 않는다', () => {
  const first = recordAffinity({ stageBefore: 1, stageAfter: 1, nextStageSeconds: 3300, stageProgress: 8 })
  assert.deepEqual(previewStagePair(first), { previous: '아는 사이', current: '친구', stage: 3 })
  assert.deepEqual(previewStagePair(null), { previous: '아는 사이', current: '친구', stage: 3 })
  const later = recordAffinity({ stageBefore: 4, stageAfter: 4, stageName: '친한 친구', stageProgress: 20, nextStageSeconds: 20 * 3600 })
  assert.deepEqual(previewStagePair(later), { previous: '친구', current: '친한 친구', stage: 4 })
  // 서버가 표에 없는 이름을 보내도(2단계 「친한 사이」) 앞 단계는 표의 1단계.
  const named = recordAffinity({ stageBefore: 2, stageAfter: 2, stageName: '친한 사이', stageProgress: 20, nextStageSeconds: 3 * 3600 })
  assert.deepEqual(previewStagePair(named), { previous: '처음 만남', current: '친한 사이', stage: 2 })
})

// 2026-12-01 backend #363: 22 · 23 `firstMeet` (the first connection with this mate; false when cancelled).
test('firstMeet × stageUp: 보이는 세계관(EP)과 단계 상승 카드', () => {
  const episode = (stage: number | null) => (stage === null ? null : worldOpenedAt(stage)?.episode ?? null)
  const first = { stageBefore: 1, stageAfter: 1, stageUp: false, nextStageSeconds: 3300, stageProgress: 8, creditedSeconds: 206 }
  const rose = { stageBefore: 1, stageAfter: 2, stageUp: true, nextStageSeconds: 4 * 3600, stageProgress: 5, creditedSeconds: 3600 }
  const zeroToOne = { stageBefore: 0, stageAfter: 1, stageUp: true, nextStageSeconds: 3300, stageProgress: 8 }
  // The first meeting alone: EP.01, and still no stage-up card.
  assert.equal(recordAffinity(first)?.levelUp, false)
  assert.equal(episode(recordOpensStage(recordAffinity(first), reportFirstMeet({ firstMeet: true }))), 1)
  // firstMeet false · missing (older server): as before, no world line.
  assert.equal(recordOpensStage(recordAffinity(first), reportFirstMeet({ firstMeet: false })), null)
  assert.equal(recordOpensStage(recordAffinity(first), reportFirstMeet({})), null)
  // A plain stage-up: the new stage's world (EP.02), whatever firstMeet says; the first meeting never replaces it.
  for (const firstMeet of [true, false, undefined]) {
    const view = recordAffinity(rose)
    assert.equal(view?.levelUp, true)
    assert.equal(episode(recordOpensStage(view, reportFirstMeet({ firstMeet }))), 2)
  }
  // 0 → 1 (the first stage reached) is EP.01 with or without firstMeet, and never a stage-up.
  for (const firstMeet of [true, false, undefined]) {
    const view = recordAffinity(zeroToOne)
    assert.equal(view?.levelUp, false)
    assert.equal(episode(recordOpensStage(view, reportFirstMeet({ firstMeet }))), 1)
  }
  // The first meeting with no `relation` at all still opens EP.01.
  assert.equal(episode(recordOpensStage(recordAffinity(null), true)), 1)
  assert.equal(recordOpensStage(recordAffinity(null), false), null)
  assert.equal(recordOpensStage(null, false), null)
})

test('reportFirstMeet: 정확히 true일 때만 첫 만남', () => {
  assert.equal(reportFirstMeet({ firstMeet: true }), true)
  for (const bad of [false, undefined, null, 'true', 1, {}]) assert.equal(reportFirstMeet({ firstMeet: bad as never }), false, String(bad))
  assert.equal(reportFirstMeet(undefined), false)
})

test('기록 화면은 firstMeet으로 세계관을 정하고, mock 22 · 23이 첫 연결에 firstMeet을 준다', () => {
  const page = readFileSync(new URL('../src/pages/ConnectionRecordPage.tsx', import.meta.url), 'utf8')
  assert.match(page, /recordOpensStage\(affinity, reportFirstMeet\(report\)\)/)
  const store = readFileSync(new URL('../src/features/local-demo/store.ts', import.meta.url), 'utf8')
  assert.match(store, /const firstMeet = !cancelled && !this\.data\.records\.some\(record => record\.characterIds\[0\] === String\(mate\.characterId\)\)/)
})
