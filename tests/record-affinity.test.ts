import assert from 'node:assert/strict'
import test from 'node:test'
import { previewStagePair, recordAffinity, recordAffinityMotion } from '../src/features/reports/record-affinity.ts'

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
