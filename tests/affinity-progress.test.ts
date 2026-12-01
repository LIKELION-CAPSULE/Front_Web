import assert from 'node:assert/strict'
import test from 'node:test'
import { affinityPercent, formatNextStageCaption, nextStageLeft, nextStageLeftCaption, resolveStageProgress } from '../src/features/mates/affinity-progress.ts'

test('returns null when relation or progress fields are absent', () => {
  assert.equal(resolveStageProgress(undefined), null)
  assert.equal(resolveStageProgress({}), null)
  assert.equal(resolveStageProgress({ stageSeconds: 600 }), null)
  assert.equal(resolveStageProgress({ stageTargetSeconds: 3600 }), null)
  assert.equal(resolveStageProgress({ stageSeconds: 600, stageTargetSeconds: 0 }), null)
  assert.equal(resolveStageProgress({ stageSeconds: 600, stageTargetSeconds: -10 }), null)
})

test('uses stageProgress directly for 0, 0.5, 1 and clamps out-of-range values', () => {
  assert.equal(resolveStageProgress({ stageProgress: 0 }), 0)
  assert.equal(resolveStageProgress({ stageProgress: 0.5 }), 0.5)
  assert.equal(resolveStageProgress({ stageProgress: 1 }), 1)
  assert.equal(resolveStageProgress({ stageProgress: -0.25 }), 0)
  assert.equal(resolveStageProgress({ stageProgress: 1.75 }), 1)
  assert.equal(resolveStageProgress({ stageProgress: Number.NaN }), null)
  assert.equal(resolveStageProgress({ stageProgress: Number.POSITIVE_INFINITY }), null)
})

test('computes and clamps ratio from stageSeconds and stageTargetSeconds', () => {
  assert.equal(resolveStageProgress({ stageSeconds: 0, stageTargetSeconds: 3600 }), 0)
  assert.equal(resolveStageProgress({ stageSeconds: 1800, stageTargetSeconds: 3600 }), 0.5)
  assert.equal(resolveStageProgress({ stageSeconds: 3600, stageTargetSeconds: 3600 }), 1)
  assert.equal(resolveStageProgress({ stageSeconds: -120, stageTargetSeconds: 3600 }), 0)
  assert.equal(resolveStageProgress({ stageSeconds: 7200, stageTargetSeconds: 3600 }), 1)
})

test('prefers stageProgress when both stageProgress and stageSeconds/stageTargetSeconds are present', () => {
  assert.equal(resolveStageProgress({ stageProgress: 0.25, stageSeconds: 1800, stageTargetSeconds: 3600 }), 0.25)
})

test('my-mates affinity view: stage, progress and the next stage', async () => {
  const { affinityProgressView } = await import('../src/features/mates/affinity-progress.ts')
  const view = affinityProgressView(
    { stage: 2, stageName: '아는 사이', nextStageName: '친구', nextLevelSeconds: 1800, stageSeconds: 900, stageTargetSeconds: 3600 },
    5,
  )
  assert.equal(view.progress, 0.25)
  assert.equal(view.nextCaption, '친구까지 30분 남음')
  assert.equal(view.isLast, false)
  // Without the remaining time or the stage seconds: no caption, no bar.
  const bare = affinityProgressView({ stage: 2, stageName: '아는 사이', nextStageName: '친구' }, 5)
  assert.equal(bare.nextCaption, null)
  assert.equal(bare.progress, null)
  assert.equal(affinityProgressView({ stage: 5, stageName: '단짝' }, 5).isLast, true)
})

test('one wording for the time left: the same 5400 s and 42 s read the same on every screen', () => {
  // The call card, the roadmap card line, the connection record and the 내 메이트 caption all come from these.
  assert.equal(nextStageLeft(5400), '1시간 30분')
  assert.equal(nextStageLeft(42), '1분 미만')
  assert.equal(nextStageLeft(59), '1분 미만')
  assert.equal(nextStageLeft(60), '1분')
  assert.equal(nextStageLeft(7920), '2시간 12분')
  assert.equal(nextStageLeftCaption('친한 친구', 5400), '친한 친구까지 1시간 30분 남음')
  assert.equal(nextStageLeftCaption(null, 42), '다음 단계까지 1분 미만 남음')
  assert.equal(nextStageLeftCaption('  ', 600), '다음 단계까지 10분 남음')
  assert.equal(formatNextStageCaption({ nextStageName: '친한 친구', nextLevelSeconds: 5400 }), '친한 친구까지 1시간 30분 남음')
  assert.equal(formatNextStageCaption({ nextLevelSeconds: 42 }), '다음 단계까지 1분 미만 남음')
})

test('one percent for every screen: rounded down, 100 only when the stage is complete', () => {
  assert.equal(affinityPercent(0), 0)
  assert.equal(affinityPercent(0.857), 85)
  assert.equal(affinityPercent(0.996), 99)
  assert.equal(affinityPercent(1), 99)
  assert.equal(affinityPercent(1, true), 100)
  assert.equal(affinityPercent(0.4, true), 100)
  assert.equal(affinityPercent(-1), 0)
  assert.equal(affinityPercent(Number.NaN), 0)
})
