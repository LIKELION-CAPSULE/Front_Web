import test from 'node:test'
import assert from 'node:assert/strict'
import { SCREEN_LABELS, TOUR_STEPS, stepPath, tourHref, tourSteps, type TourContext } from '../src/features/tour/tour-steps.ts'
import { SPOT_RADIUS, closedSpot, spotBetween, spotlightTransforms } from '../src/features/tour/tour-spotlight.ts'

const ALL_ON: TourContext = { mateId: 'chaerin', features: { affinity: true, world: true } }
const PRODUCTION: TourContext = { mateId: 'chaerin', features: { affinity: false, world: false } }

test('the core flow only, in 6 steps: mate card → practice call → my mates → records → attendance → the last card', () => {
  // User decision 2026-11-30 (from 11): the mate detail, the call's mode and the account settings are left out.
  for (const context of [ALL_ON, PRODUCTION]) {
    const steps = tourSteps(context)
    assert.deepEqual(steps.map((step) => step.id), ['home-mates', 'call-talk', 'my-mates', 'records', 'home-attendance', 'outro'])
    assert.deepEqual(steps.map((step) => step.screen), ['home', 'call', 'my-mates', 'records', 'home', 'outro'])
  }
  const steps = tourSteps(ALL_ON)
  assert.deepEqual(steps.at(-1)!.marks, [])
  assert.ok(steps.at(-1)!.note?.includes('설정'), 'the last card says where the settings are')
  for (const step of steps) assert.ok(SCREEN_LABELS[step.screen])
})

test('step ids are unique; every step but the outro lights something', () => {
  const ids = TOUR_STEPS.map((step) => step.id)
  assert.equal(new Set(ids).size, ids.length)
  for (const step of TOUR_STEPS) {
    if (step.screen === 'outro') continue
    assert.ok(step.marks.length > 0, step.id)
    for (const mark of step.marks) assert.ok(mark.targets.length > 0, step.id)
  }
})

test('every step names its mascot pose; the outro cheers', () => {
  for (const step of TOUR_STEPS) assert.ok(step.pose, step.id)
  assert.equal(TOUR_STEPS.at(-1)!.pose, 'cheer')
})

test('the practice call keeps the dock, the chat and the mate’s face clear of the mascot, and lights the dock', () => {
  assert.deepEqual(TOUR_STEPS.find((step) => step.id === 'call-talk')!.marks[0]!.targets, ['[data-tour="call-dock"] .connection-controls'])
  for (const step of TOUR_STEPS.filter((value) => value.screen === 'call')) {
    const selectors = (step.avoid ?? []).map((avoid) => avoid.selector)
    assert.ok(selectors.some((selector) => selector.includes('call-dock')), step.id)
    assert.ok(selectors.includes('#tour-call-chat'), step.id)
    const face = step.avoid!.find((avoid) => avoid.selector.includes('connection-mate-figure'))
    assert.ok(face?.area && face.area.left > 0 && face.area.right < 1, step.id)
  }
})

test('feature-flagged marks go when the flag is off (production); the step keeps its place and speaks without them', () => {
  const production = tourSteps(PRODUCTION)
  assert.equal(production.length, 6)
  const mates = production.find((step) => step.id === 'my-mates')!
  assert.ok(mates.marks.every((mark) => !mark.feature))
  assert.doesNotMatch(mates.say, /친밀도|표정|세계관/)
  const development = tourSteps(ALL_ON)
  assert.match(development.find((step) => step.id === 'my-mates')!.say, /친밀도/)
  assert.ok(development.find((step) => step.id === 'my-mates')!.marks.some((mark) => mark.targets.includes('[data-tour="my-mates-affinity"]')))
  for (const step of TOUR_STEPS) assert.doesNotMatch(`${step.say} ${step.sayWithout ?? ''}`, /표정/, step.id)
})

test('each screen has its own address; the first mate is used for the detail and the practice call', () => {
  const byId = (id: string) => TOUR_STEPS.find((step) => step.id === id)!
  const context: TourContext = { ...PRODUCTION, mateId: 'dohyun' }
  assert.equal(stepPath(byId('home-mates'), context), '/')
  assert.equal(stepPath(byId('call-talk'), context), '/tour/call/dohyun')
  assert.equal(stepPath(byId('my-mates'), context), '/mates/me?mate=dohyun')
  assert.equal(stepPath(byId('records'), context), '/records')
  assert.equal(stepPath(byId('outro'), context), '/')
  assert.equal(tourHref(byId('home-mates'), context), '/?tour=home-mates')
  assert.equal(tourHref(byId('my-mates'), context), '/mates/me?mate=dohyun&tour=my-mates')
})

test('every line is one or two short sentences in the mascot’s 반말, and names what its step lights', () => {
  const features: Record<string, readonly string[]> = {
    'home-mates': ['메이트', '연결'],
    'call-talk': ['채팅', '누르고 말하기', '미니 모드', '끊기'],
    'my-mates': ['시간', '캡슐', '친밀도', '세계관'],
    records: ['날짜', '기록'],
    'home-attendance': ['출석', '크레딧', '대화 모드', '음성'],
  }
  for (const step of TOUR_STEPS) {
    for (const line of [step.say, step.sayWithout, step.sayWithoutPip].filter((value): value is string => Boolean(value))) {
      const sentences = line.split(/(?<=[.!?])\s+/).filter(Boolean)
      assert.ok(sentences.length >= 1 && sentences.length <= 2, `${step.id}: ${line}`)
      assert.ok(Array.from(line).length <= 60, `${step.id} is short: ${line}`)
      for (const sentence of sentences) assert.doesNotMatch(sentence, /(요|니다)[.!?]?$/, `${step.id}: ${sentence}`)
    }
    for (const word of features[step.id] ?? []) assert.ok(step.say.includes(word), `${step.id} names ${word}`)
  }
})

test('the light: four shades and four corner caps around the hole, the side strips as tall as the hole', () => {
  const width = 1440, height = 900
  const spot = { left: 100, top: 200, width: 300, height: 120 }
  const t = spotlightTransforms(spot, width, height)
  assert.equal(t.top, 'translate3d(0px, -700px, 0)', 'the top sheet ends at the hole’s top')
  assert.equal(t.bottom, 'translate3d(0px, 320px, 0)', 'the bottom sheet starts at the hole’s bottom')
  assert.equal(t.left, 'translate3d(-1340px, 200px, 0)', 'the left strip ends at the hole’s left')
  assert.equal(t.right, 'translate3d(400px, 200px, 0)')
  assert.equal(t.strip, 120, 'the strips are as tall as the hole (a scale would stretch their blur)')
  assert.equal(t.br, `translate3d(${400 - SPOT_RADIUS}px, ${320 - SPOT_RADIUS}px, 0)`)
  assert.equal(t.corners, true)
  assert.equal(spotlightTransforms({ ...spot, height: 20 }, width, height).corners, false, 'no caps on a hole too small for them')
  // No hole: the sheets meet in the middle and cover the screen.
  const closed = spotlightTransforms(closedSpot(width, height), width, height)
  assert.equal(closed.top, 'translate3d(0px, -450px, 0)')
  assert.equal(closed.bottom, 'translate3d(0px, 450px, 0)')
  assert.equal(closed.strip, 0)
})

test('a hole between two holes is on whole pixels, from where it is to where it goes', () => {
  const from = { left: 0, top: 0, width: 100, height: 100 }
  const to = { left: 101, top: 51, width: 301, height: 11 }
  assert.deepEqual(spotBetween(from, to, 0), from)
  assert.deepEqual(spotBetween(from, to, 1), to)
  for (const value of Object.values(spotBetween(from, to, 0.37))) assert.ok(Number.isInteger(value))
})

// Safety (no real click, connectMate, session / message / event / reaction call, getUserMedia or PIP during the tour)
// is checked on the running app, not in the source: scripts/check-service-tour.mjs.

test('without PIP (Safari) the call step does not offer it, and keeps the rest of its line', () => {
  const withPip = tourSteps({ ...ALL_ON, pip: true }).find((step) => step.id === 'call-talk')!
  const unset = tourSteps(ALL_ON).find((step) => step.id === 'call-talk')!
  const without = tourSteps({ ...ALL_ON, pip: false }).find((step) => step.id === 'call-talk')!
  assert.match(withPip.say, /미니 모드/)
  assert.equal(unset.say, withPip.say, 'omitted: PIP is offered')
  assert.doesNotMatch(without.say, /미니 모드/)
  for (const word of ['채팅', '누르고 말하기', '끊기']) assert.ok(without.say.includes(word), word)
  assert.deepEqual(without.marks, withPip.marks)
  // Only the call step changes; the other steps speak the same lines.
  const a = tourSteps({ ...ALL_ON, pip: true }), b = tourSteps({ ...ALL_ON, pip: false })
  assert.deepEqual(a.map((step) => step.id), b.map((step) => step.id))
  for (const [i, step] of a.entries()) if (step.id !== 'call-talk') assert.equal(b[i]!.say, step.say)
  // No other line names PIP, so no other step needs its own line.
  for (const step of TOUR_STEPS) if (!step.sayWithoutPip) assert.doesNotMatch(`${step.say} ${step.sayWithout ?? ''} ${step.note ?? ''}`, /미니 모드/, step.id)
})

test('practice call: the mate\'s frame follows her greeting typing (data-speaking), like the real call screen', async () => {
  const { readFileSync } = await import('node:fs')
  const source = readFileSync(new URL('../src/features/tour/TourCallPage.tsx', import.meta.url), 'utf8')
  const section = source.match(/<section className="connection-mate"[^>]*>/)?.[0] ?? ''
  assert.match(section, /data-speaking=\{greeting \|\| undefined\}/)
  assert.match(source, /onTypingChange=\{setGreeting\}/)
})
