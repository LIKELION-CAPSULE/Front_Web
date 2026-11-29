import assert from 'node:assert/strict'
import test from 'node:test'
import { affinityRoadmap, AFFINITY_SEEN_PREFIX, roadmapCardLine, roadmapCondition, takeStageUp } from '../src/features/mates/affinity-roadmap.ts'
import { mateWorldsForStage } from '../src/features/mates/mate-worlds.ts'

const fmt = (seconds: number) => {
  const minutes = Math.round(seconds / 60)
  const hours = Math.floor(minutes / 60)
  return hours ? `${hours}시간${minutes % 60 ? ` ${minutes % 60}분` : ''}` : `${minutes}분`
}
const content = [1, 2, 3, 4, 5].map((episode) => ({ episode, place: `장소${episode}`, title: `세계${episode}` }))

test('the road: reached ✓, the current stage, locked ones; each stage carries the world it opens', () => {
  const worlds = mateWorldsForStage(3, { content })
  const roadmap = affinityRoadmap({ stage: 3, stageName: '친구', nextStageName: '친한 친구', nextLevelSeconds: 5400, stageProgress: 0.85 }, worlds)
  assert.deepEqual(roadmap.stages.map((item) => item.state), ['done', 'done', 'current', 'locked', 'locked'])
  assert.deepEqual(roadmap.stages.map((item) => item.world?.episode), [1, 2, 3, 4, 5])
  assert.equal(roadmap.current, 3)
  assert.equal(roadmap.top, false)
  // 10 hours by the table (5 → 15), and the server's 1.5 h left at 85% agrees (10 h): the table's span.
  assert.deepEqual(roadmap.progress, { ratio: 0.85, leftSeconds: 5400, spanSeconds: 36000, doneSeconds: 30600 })
})

test('the current and next names are the server\'s; the others the table\'s', () => {
  // Production 2026-11: the server's stage 2 is 「친한 사이」, the table's 「아는 사이」.
  const roadmap = affinityRoadmap({ stage: 2, stageName: '친한 사이', nextStageName: '친구', nextLevelSeconds: 3600, stageProgress: 0.75 })
  assert.deepEqual(roadmap.stages.map((item) => item.name), ['처음 만남', '친한 사이', '친구', '친한 친구', '단짝'])
  assert.deepEqual(roadmap.stages.map((item) => item.serverName), [false, true, true, false, false])
})

test('a span the server contradicts comes from the server\'s own numbers; none without the time left', () => {
  // Table says 4 h for stage 2 → 3; the server: 1 h left at 50% → 2 h.
  const odd = affinityRoadmap({ stage: 2, stageName: '아는 사이', nextLevelSeconds: 3600, stageProgress: 0.5 })
  assert.equal(odd.progress?.spanSeconds, 7200)
  assert.equal(odd.progress?.doneSeconds, 3600)
  // More left than the table's whole span: the server's numbers.
  const longer = affinityRoadmap({ stage: 1, stageName: '처음 만남', nextLevelSeconds: 7200, stageProgress: 0 })
  assert.equal(longer.progress?.spanSeconds, 7200)
  const noTime = affinityRoadmap({ stage: 3, stageName: '친구', stageProgress: 0.4 })
  assert.deepEqual(noTime.progress, { ratio: 0.4, leftSeconds: null, spanSeconds: null, doneSeconds: null })
  assert.equal(affinityRoadmap({ stage: 3, stageName: '친구' }).progress, null)
})

test('the top stage is full; out-of-range stages are clamped', () => {
  const top = affinityRoadmap({ stage: 5, stageName: '단짝', stageProgress: 1 })
  assert.equal(top.top, true)
  assert.equal(top.progress?.ratio, 1)
  assert.deepEqual(top.stages.map((item) => item.state), ['done', 'done', 'done', 'done', 'current'])
  assert.equal(affinityRoadmap({ stage: 9, stageName: '?' }).current, 5)
  assert.equal(affinityRoadmap({ stage: 0, stageName: '?' }).current, 1)
})

test('what opens each stage, in words: the server\'s time for the next, 「약」 the table\'s for the rest', () => {
  const roadmap = affinityRoadmap({ stage: 3, stageName: '친구', nextStageName: '친한 친구', nextLevelSeconds: 5400, stageProgress: 0.85 })
  const [first, second, third, fourth, fifth] = roadmap.stages
  assert.equal(roadmapCondition(first!, roadmap, fmt), '처음 연결하면 시작해요')
  assert.equal(roadmapCondition(second!, roadmap, fmt), '달성했어요')
  assert.equal(roadmapCondition(third!, roadmap, fmt), '지금 단계 · 다음 단계까지 1시간 30분')
  assert.equal(roadmapCondition(fourth!, roadmap, fmt), '1시간 30분 더 함께하면 열려요')
  assert.equal(roadmapCondition(fifth!, roadmap, fmt), '함께한 시간 약 40시간이 되면 열려요')
  assert.deepEqual(roadmap.stages.map((item) => roadmapCardLine(item, roadmap, fmt)), [
    '달성', '달성', '친한 친구까지 1시간 30분', '1시간 30분 더 함께하면', '함께한 시간 약 40시간',
  ])
  const top = affinityRoadmap({ stage: 5, stageName: '단짝' })
  assert.equal(roadmapCardLine(top.stages[4]!, top, fmt), '가장 가까운 사이')
  assert.equal(roadmapCondition(top.stages[4]!, top, fmt), '가장 가까운 사이가 됐어요')
})

function memory() {
  const map = new Map<string, string>()
  return { map, getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => void map.set(key, value) }
}

test('the stage-up plays once per account and mate: the first visit only remembers', () => {
  const store = memory()
  assert.equal(takeStageUp(store, 7, 'chaerin', 2), null, 'first visit')
  assert.equal(store.map.get(`${AFFINITY_SEEN_PREFIX}7:chaerin`), '2')
  assert.equal(takeStageUp(store, 7, 'chaerin', 2), null, 'same stage')
  assert.deepEqual(takeStageUp(store, 7, 'chaerin', 4), { from: 2, to: 4 })
  assert.equal(takeStageUp(store, 7, 'chaerin', 4), null, 'played once')
  // Another mate, another account: their own.
  assert.equal(takeStageUp(store, 7, 'dohyun', 3), null)
  assert.equal(takeStageUp(store, 8, 'chaerin', 5), null)
  // A lower stage (a reset conversation keeps the stage, but a stale store must not replay): remembered, nothing plays.
  assert.equal(takeStageUp(store, 7, 'chaerin', 1), null)
  assert.equal(store.map.get(`${AFFINITY_SEEN_PREFIX}7:chaerin`), '1')
})

test('no store, no user, broken values or a throwing store: nothing plays, nothing throws', () => {
  assert.equal(takeStageUp(null, 7, 'chaerin', 3), null)
  assert.equal(takeStageUp(memory(), null, 'chaerin', 3), null)
  const store = memory()
  store.map.set(`${AFFINITY_SEEN_PREFIX}7:chaerin`, 'x')
  assert.equal(takeStageUp(store, 7, 'chaerin', 3), null)
  assert.equal(store.map.get(`${AFFINITY_SEEN_PREFIX}7:chaerin`), '3')
  const broken = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
  assert.doesNotThrow(() => takeStageUp(broken, 7, 'chaerin', 3))
})
