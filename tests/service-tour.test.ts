import test from 'node:test'
import assert from 'node:assert/strict'
import { ATTENDANCE_NOTE, MATE_FACE_AREA, SCREEN_LABELS, TOUR_STEPS, stepPath, tourHref, tourSteps, type TourContext } from '../src/features/tour/tour-steps.ts'
import { DAILY_ATTENDANCE_CREDIT } from '../src/features/attendance/attendance-config.ts'
import { PRACTICE_TAP_EVENT, PRACTICE_TAP_LINE_EVENT, announcePracticeLine, pressPracticeMate } from '../src/features/tour/tour-tap.ts'
import { SPOT_RADIUS, closedSpot, spotBetween, spotlightTransforms } from '../src/features/tour/tour-spotlight.ts'

const ALL_ON: TourContext = { mateId: 'chaerin', features: { affinity: true } }
const PRODUCTION: TourContext = { mateId: 'chaerin', features: { affinity: false } }
const byId = (id: string) => TOUR_STEPS.find((step) => step.id === id)!

test('the four pillars and the last card: 메이트 선택 → 대화·반응 → 미니 모드 → 친밀도·세계관 → 마무리 (5 steps)', () => {
  // PM 의견 + user decision 2026-12-01: 내 기록 and 출석 are no steps any more (출석 is a line on the last card).
  for (const context of [ALL_ON, PRODUCTION, { ...ALL_ON, pip: false }]) {
    const steps = tourSteps(context)
    assert.deepEqual(steps.map((step) => step.id), ['home-mates', 'call-chat', 'call-minimode', 'my-mates', 'outro'])
    assert.deepEqual(steps.map((step) => step.screen), ['home', 'call', 'call', 'my-mates', 'outro'])
  }
  for (const step of TOUR_STEPS) assert.ok(SCREEN_LABELS[step.screen], step.id)
  assert.equal(Object.keys(SCREEN_LABELS).includes('records'), false, 'no 내 기록 screen in the tour')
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

test('the PM’s titles and lines, in the polite form, step by step', () => {
  const lines = TOUR_STEPS.map((step) => [step.id, step.title, step.say])
  assert.deepEqual(lines, [
    ['home-mates', '나만의 메이트를 선택해요', '서로 다른 매력을 가진 메이트 중 마음에 드는 친구를 만나 보세요.'],
    ['call-chat', '자유롭게 대화를 나눠요', '메이트는 함께 나눈 이야기를 기억해요. 사소한 일상부터 고민까지, 둘만의 이야기를 만들어 보세요.'],
    ['call-minimode', '작은 화면으로 언제든 함께해요', '공부할 때도, 작업할 때도! 미니 모드를 켜면 다른 화면에서도 메이트를 곁에 둘 수 있어요.'],
    ['my-mates', '메이트와 조금씩 가까워져요', '함께하는 시간이 늘어날수록 메이트의 새로운 모습과 일상을 하나씩 만나 볼 수 있어요.'],
    ['outro', '준비 끝!', '이제 메이트를 만나러 가 볼까요?'],
  ])
})

test('every line ends with a full stop (the outro asks), and 「만나 보세요」 is spaced', () => {
  for (const step of TOUR_STEPS) {
    const lines = [step.say, step.sayWithout, step.sayWithoutPip, step.sayViewOnlyPip].filter((text): text is string => Boolean(text))
    for (const line of lines) assert.match(line, step.id === 'outro' ? /[.?]$/ : /\.$/, `${step.id}: ${line}`)
    for (const line of lines) assert.doesNotMatch(line, /만나(보|볼)/, `${step.id}: ${line}`)
  }
})

test('every line is one or two short sentences, polite (요), and names what its step lights', () => {
  const features: Record<string, readonly string[]> = {
    'home-mates': ['메이트'],
    'call-chat': ['이야기'],
    'call-minimode': ['미니 모드'],
    'my-mates': ['시간', '메이트'],
  }
  for (const step of TOUR_STEPS) {
    const lines = [step.say, step.sayWithout, step.sayWithoutPip, step.sayViewOnlyPip, step.hint, ...(step.notes ?? [])].filter((value): value is string => Boolean(value))
    for (const line of lines) {
      const sentences = line.split(/(?<=[.!?])\s+/).filter(Boolean)
      assert.ok(sentences.length >= 1 && sentences.length <= 2, `${step.id}: ${line}`)
      assert.ok(Array.from(line).length <= 70, `${step.id} is short: ${line}`)
      // The line ends polite (the PM's 「공부할 때도, 작업할 때도!」 is a lead-in fragment before it).
      assert.match(sentences.at(-1)!, /요[.!?]?$/, `${step.id}: ${line}`)
    }
    for (const word of features[step.id] ?? []) assert.ok(step.say.includes(word), `${step.id} names ${word}`)
    // Nothing of the old words: the lines are not 반말 and no step still talks of PIP.
    assert.doesNotMatch(`${step.title} ${step.say} ${step.sayWithout ?? ''} ${step.sayWithoutPip ?? ''} ${step.sayViewOnlyPip ?? ''}`, /PIP|PiP|해 봐|할 거야|줄게/, step.id)
  }
})

test('the last card also says the day’s credits (the attendance rule’s amount) and where the settings are', () => {
  const outro = tourSteps(ALL_ON).at(-1)!
  assert.deepEqual(outro.marks, [])
  assert.equal(ATTENDANCE_NOTE, `매일 출석하면 ${DAILY_ATTENDANCE_CREDIT.toLocaleString('en-US')} 크레딧을 받아요.`)
  assert.match(ATTENDANCE_NOTE, /1,500/)
  assert.ok(outro.notes?.includes(ATTENDANCE_NOTE))
  assert.ok(outro.notes?.some((note) => note.includes('설정')), 'the last card says where the settings are')
})

test('the practice call: both call steps keep the dock, the chat and the mate’s face clear of the mascot', () => {
  for (const step of TOUR_STEPS.filter((value) => value.screen === 'call')) {
    const selectors = (step.avoid ?? []).map((avoid) => avoid.selector)
    assert.ok(selectors.some((selector) => selector.includes('call-dock')), step.id)
    assert.ok(selectors.includes('#tour-call-chat'), step.id)
    const face = step.avoid!.find((avoid) => avoid.selector.includes('connection-mate-figure'))
    assert.deepEqual(face?.area, MATE_FACE_AREA, step.id)
    assert.ok(face!.area!.left > 0 && face!.area!.right < 1, step.id)
  }
})

test('대화·반응: the chat step lights the mate and the chat input and lets the mate be pressed; no other step does', () => {
  const chat = byId('call-chat')
  assert.equal(chat.tapMate, true)
  assert.ok(chat.hint && chat.hint.includes('메이트'))
  const targets = chat.marks.flatMap((mark) => mark.targets)
  assert.ok(targets.includes('[data-tour="call-mate"]'))
  assert.ok(targets.includes('[data-tour="call-composer"]'))
  for (const step of TOUR_STEPS) if (step.id !== 'call-chat') assert.ok(!step.tapMate && !step.hint, step.id)
})

test('미니 모드: its step lights the dock’s 미니 모드 button (「추가 도구」 when the dock folds it)', () => {
  const targets = byId('call-minimode').marks[0]!.targets
  assert.equal(targets[0], '[data-tour="call-dock"] [data-action="pip"]')
  assert.ok(targets.includes('[data-tour="call-dock"] [data-action="more"]'))
  assert.ok(targets.includes('[data-tour="call-dock"] .connection-controls'), 'then the whole dock')
})

test('without 미니 모드 (older Firefox, phones) its step does not offer it, says where it works, and keeps its place and marks', () => {
  const withPip = tourSteps({ ...ALL_ON, pip: true }).find((step) => step.id === 'call-minimode')!
  const unset = tourSteps(ALL_ON).find((step) => step.id === 'call-minimode')!
  const without = tourSteps({ ...ALL_ON, pip: false }).find((step) => step.id === 'call-minimode')!
  assert.match(withPip.say, /켜면/)
  assert.equal(unset.say, withPip.say, 'omitted: 미니 모드 is offered')
  assert.doesNotMatch(without.say, /켜면/)
  assert.match(without.say, /Chrome·Edge/)
  assert.equal(without.title, withPip.title)
  assert.deepEqual(without.marks, withPip.marks)
  // Only that step changes; the other steps speak the same lines.
  const a = tourSteps({ ...ALL_ON, pip: true }), b = tourSteps({ ...ALL_ON, pip: false })
  for (const [i, step] of a.entries()) if (step.id !== 'call-minimode') assert.deepEqual(b[i], step)
  // No other step names 미니 모드, so no other step needs its own line.
  for (const step of TOUR_STEPS) if (!step.sayWithoutPip) assert.doesNotMatch(`${step.title} ${step.say} ${step.sayWithout ?? ''} ${(step.notes ?? []).join(' ')}`, /미니 모드/, step.id)
})

test('친밀도·세계관: the affinity card is lit; with the feature off (production) the step keeps its place and lights the time and capsules instead', () => {
  const development = tourSteps(ALL_ON).find((step) => step.id === 'my-mates')!
  assert.deepEqual(development.marks.map((mark) => mark.targets[0]), ['[data-tour="my-mates-affinity"]'])
  assert.match(development.say, /새로운 모습/)
  const production = tourSteps(PRODUCTION).find((step) => step.id === 'my-mates')!
  assert.deepEqual(production.marks.map((mark) => mark.targets[0]), ['[data-tour="my-mates-total"]', '[data-tour="my-mates-recent"]'])
  assert.ok(production.marks.every((mark) => !mark.feature))
  assert.doesNotMatch(`${production.title} ${production.say}`, /친밀도|표정|세계관|새로운 모습/, 'it must not name a hidden feature')
  for (const step of TOUR_STEPS) assert.doesNotMatch(`${step.say} ${step.sayWithout ?? ''}`, /표정/, step.id)
})

test('a step whose marks are all behind an off flag goes; one with marks left speaks its Without lines', () => {
  const script = [
    { id: 'gone', screen: 'my-mates' as const, title: 'a', say: 'b', marks: [{ targets: ['x'], feature: 'affinity' as const }] },
    { id: 'kept', screen: 'my-mates' as const, title: 'c', say: 'd', titleWithout: 'e', sayWithout: 'f', marks: [{ targets: ['x'], feature: 'affinity' as const }, { targets: ['y'] }] },
    { id: 'plain', screen: 'my-mates' as const, title: 'g', say: 'h', marks: [{ targets: ['z'] }] },
  ]
  const off = tourSteps(PRODUCTION, script)
  assert.deepEqual(off.map((step) => step.id), ['kept', 'plain'])
  assert.deepEqual([off[0]!.title, off[0]!.say, off[0]!.marks.length], ['e', 'f', 1])
  assert.deepEqual([off[1]!.title, off[1]!.say], ['g', 'h'])
  assert.deepEqual(tourSteps(ALL_ON, script).map((step) => step.title), ['a', 'c', 'g'])
})

test('each screen has its own address; the first mate is used for the practice call and 내 메이트', () => {
  const context: TourContext = { ...PRODUCTION, mateId: 'dohyun' }
  assert.equal(stepPath(byId('home-mates'), context), '/')
  assert.equal(stepPath(byId('call-chat'), context), '/tour/call/dohyun')
  assert.equal(stepPath(byId('call-minimode'), context), '/tour/call/dohyun')
  assert.equal(stepPath(byId('my-mates'), context), '/mates/me?mate=dohyun')
  assert.equal(stepPath(byId('outro'), context), '/')
  assert.equal(tourHref(byId('home-mates'), context), '/?tour=home-mates')
  assert.equal(tourHref(byId('call-minimode'), context), '/tour/call/dohyun?tour=call-minimode')
  assert.equal(tourHref(byId('my-mates'), context), '/mates/me?mate=dohyun&tour=my-mates')
})

test('the press on the practice mate reaches the practice call as one window event, carrying nothing', () => {
  const heard: string[] = []
  const target = { dispatchEvent: (event: Event) => { heard.push(event.type); return true } }
  pressPracticeMate(target)
  assert.deepEqual(heard, [PRACTICE_TAP_EVENT])
})

test('her answer goes to the tour layer as one event carrying the line (it is read out there, the call is inert)', () => {
  const heard: { type: string; text: unknown }[] = []
  const target = { dispatchEvent: (event: Event) => { heard.push({ type: event.type, text: (event as CustomEvent).detail?.text }); return true } }
  announcePracticeLine('왔냐.', target)
  assert.deepEqual(heard, [{ type: PRACTICE_TAP_LINE_EVENT, text: '왔냐.' }])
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

test('practice call: the mate\'s frame follows her greeting typing (data-speaking), like the real call screen', async () => {
  const { readFileSync } = await import('node:fs')
  const source = readFileSync(new URL('../src/features/tour/TourCallPage.tsx', import.meta.url), 'utf8')
  const section = source.match(/<section className="connection-mate"[^>]*>/)?.[0] ?? ''
  assert.match(section, /data-speaking=\{greeting \|\| undefined\}/)
  assert.match(source, /onTypingChange=\{setGreeting\}/)
})

test('Safari (미니 모드(보기 전용)): its step offers it as view-only, keeps its place and marks; other steps unchanged', () => {
  const withPip = tourSteps({ ...ALL_ON, pip: true }).find((step) => step.id === 'call-minimode')!
  const viewOnly = tourSteps({ ...ALL_ON, pip: true, pipViewOnly: true }).find((step) => step.id === 'call-minimode')!
  assert.match(viewOnly.say, /Safari/)
  assert.match(viewOnly.say, /보기 전용/)
  assert.equal(viewOnly.title, withPip.title)
  assert.deepEqual(viewOnly.marks, withPip.marks)
  const a = tourSteps({ ...ALL_ON, pip: true }), b = tourSteps({ ...ALL_ON, pip: true, pipViewOnly: true })
  for (const [i, step] of a.entries()) if (step.id !== 'call-minimode') assert.deepEqual(b[i], step)
  // No 미니 모드 at all wins over view-only.
  const none = tourSteps({ ...ALL_ON, pip: false, pipViewOnly: true }).find((step) => step.id === 'call-minimode')!
  assert.match(none.say, /Chrome·Edge·Safari/)
})
