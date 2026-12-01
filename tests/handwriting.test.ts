import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { launchMates, mateHandwriting } from '../src/features/mates/catalog.ts'
import { handwritingSegments, handwritingShownText, HANDWRITING_FAMILY, isHandwritingId } from '../src/features/mates/handwriting.ts'

const text = (segments: ReturnType<typeof handwritingSegments>) => segments.map((s) => (typeof s === 'string' ? s : s.original)).join('')

test('a font keeps every character of the line: the stand-ins only change what is drawn', () => {
  const line = '…그거 나도 몰라. 「너 혼자」 끙끙대는 거 — 답답하니까…'
  for (const id of Object.keys(HANDWRITING_FAMILY) as Array<keyof typeof HANDWRITING_FAMILY>) {
    assert.equal(text(handwritingSegments(line, id)), line)
  }
})

test('Nanum Pen Script and Nanum Brush Script have no … 「 」 —, so both draw them as stand-ins', () => {
  assert.deepEqual(handwritingSegments('…응. 「그래」', 'nanum-pen'), [
    { original: '…', shown: '...' }, '응. ', { original: '「', shown: '“' }, '그래', { original: '」', shown: '”' },
  ])
  assert.deepEqual(handwritingSegments('…응. 「그래」', 'nanum-brush'), handwritingSegments('…응. 「그래」', 'nanum-pen'))
  assert.deepEqual(handwritingSegments('수고했어', 'nanum-pen'), ['수고했어'])
  assert.deepEqual(handwritingSegments('', 'nanum-pen'), [])
})

test('the middle dot is missing from both fonts, so it is drawn as the Hangul dot that each font has', () => {
  for (const id of Object.keys(HANDWRITING_FAMILY) as Array<keyof typeof HANDWRITING_FAMILY>) {
    assert.deepEqual(handwritingSegments('공부·시험', id), ['공부', { original: '·', shown: 'ㆍ' }, '시험'])
    assert.equal(handwritingShownText('「공부·시험…」—', id), '“공부ㆍ시험...”-')
  }
})

test('the stand-ins are what the loader asks the font for, so their slices are fetched with the line', () => {
  assert.equal(handwritingShownText('수고했어', 'nanum-pen'), '수고했어')
  assert.equal(handwritingShownText('', 'nanum-brush'), '')
})

test('the launch mates each have a handwriting font; an unknown mate has none', () => {
  assert.equal(mateHandwriting('chaerin'), 'nanum-pen')
  assert.equal(mateHandwriting('dohyun'), 'nanum-brush')
  assert.equal(mateHandwriting('someone-else'), undefined)
  assert.equal(mateHandwriting(undefined), undefined)
  for (const mate of launchMates) assert.ok(mate.handwriting === undefined || isHandwritingId(mate.handwriting))
  assert.equal(isHandwritingId('comic-sans'), false)
})

test('every handwriting font has its stylesheet, a licence notice and a family declared in it', () => {
  const licences: Record<string, string> = { 'nanum-pen': 'NanumPenScript-OFL.txt', 'nanum-brush': 'NanumBrushScript-OFL.txt' }
  for (const [id, family] of Object.entries(HANDWRITING_FAMILY)) {
    const css = readFileSync(new URL(`../src/styles/fonts/hand-${id}.css`, import.meta.url), 'utf8')
    assert.ok(css.includes(`font-family: '${family}'`), `${id} declares ${family}`)
    assert.ok(readdirSync(new URL('../public/licenses/', import.meta.url)).includes(licences[id]), `${id} licence notice`)
  }
})

test('the pixel font is declared once, as the Bold slices, with its notice', () => {
  const css = readFileSync(new URL('../src/styles/fonts/pixel-font-faces.css', import.meta.url), 'utf8')
  assert.equal(css.match(/font-family: 'Capsule Pixel'/g)?.length, 3)
  assert.ok(readdirSync(new URL('../public/licenses/', import.meta.url)).includes('Galmuri-OFL.txt'))
})

test('the pixel font\'s small first slice covers every fixed label, so those screens fetch nothing bigger', async () => {
  const { AFFINITY_STAGES } = await import('../src/features/mates/affinity-stages.ts')
  const css = readFileSync(new URL('../src/styles/fonts/pixel-font-faces.css', import.meta.url), 'utf8')
  const core = css.split('@font-face').find((face) => face.includes('Bold-core.woff2'))
  assert.ok(core, 'the core slice is declared')
  const range = /unicode-range:\s*([^;]+);/.exec(core)?.[1] ?? ''
  const covers = (character: string) => {
    const code = character.codePointAt(0) ?? 0
    return range.split(',').some((part) => {
      const [from, to = from] = part.trim().replace('U+', '').split('-').map((value) => parseInt(value, 16))
      return code >= from && code <= to
    })
  }
  const labels = ['말하는 중', '친밀도 상승', 'N일차 EP.0123456789 ·', ...launchMates.map((mate) => mate.name), ...AFFINITY_STAGES.map((stage) => stage.name)]
  for (const label of labels) for (const character of label.replace('N', 'n')) assert.ok(covers(character), `${character} of 「${label}」 is in the core slice`)
})

test('each handwriting font is scaled to the body text in its own @font-face (size-adjust), not per screen', () => {
  for (const id of Object.keys(HANDWRITING_FAMILY)) {
    const css = readFileSync(new URL(`../src/styles/fonts/hand-${id}.css`, import.meta.url), 'utf8')
    const faces = css.split('@font-face').slice(1)
    assert.ok(faces.length > 80, `${id} keeps Google's slices`)
    for (const face of faces) {
      const adjust = /size-adjust:\s*([\d.]+)%/.exec(face)?.[1]
      assert.ok(adjust && Number(adjust) > 110 && Number(adjust) < 150, `${id}: every slice carries a size-adjust`)
      assert.match(face, /ascent-override:/); assert.match(face, /descent-override:/); assert.match(face, /line-gap-override: 0%/)
    }
  }
  const rules = readFileSync(new URL('../src/styles/handwriting.css', import.meta.url), 'utf8')
  const screenRules = rules.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\.hand-sub-original \{[^}]*\}/, '')
  assert.ok(!/--hand-scale|font-size/.test(screenRules), 'no per-font font-size in the screen rules')
})

test('a line waiting for its font stays in the accessibility tree: transparent, never visibility:hidden or display:none', () => {
  const css = readFileSync(new URL('../src/styles/handwriting.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const pending = [...css.matchAll(/([^{}]*\[data-hand-pending\][^{}]*)\{([^}]*)\}/g)]
  assert.ok(pending.length > 0, 'a pending rule exists')
  for (const [, , body] of pending) {
    assert.match(body!, /color:\s*transparent/)
    assert.ok(!/visibility:\s*hidden|display:\s*none|opacity:\s*0/.test(body!), 'no rule that hides it from screen readers')
  }
})
