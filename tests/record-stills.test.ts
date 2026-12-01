import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CUBISM_TO_V2_EXPRESSION } from '../src/features/mate-render/expression-map.ts'
import { CHAERIN_V2_RENDERS } from '../src/features/mate-render/aliving-view.ts'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

/** Canvas size of a WebP with alpha (VP8X). */
function webpSize(path: string): [number, number] {
  const bytes = readFileSync(new URL(path, import.meta.url))
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', path)
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', path)
  assert.equal(bytes.toString('ascii', 12, 16), 'VP8X', `${path} keeps its transparent background`)
  return [1 + bytes.readUIntLE(24, 3), 1 + bytes.readUIntLE(27, 3)]
}

/** The record faces as v2 names, read from the mapping MatePreview's record mode uses (record-stills.ts). */
function recordFaces(): { smile: string; celebrate: string } {
  const config = read('../src/features/auth/login-backgrounds/desktop/desktop-config.ts')
  const greet = new RegExp(`\\n  greet: '([^']+)'`).exec(config)?.[1] ?? ''
  const celebrate = /RECORD_CELEBRATE_EXPRESSION = '([^']+)'/.exec(read('../src/features/mates/record-stills.ts'))?.[1] ?? ''
  return { smile: CUBISM_TO_V2_EXPRESSION[greet]!, celebrate: CUBISM_TO_V2_EXPRESSION[celebrate]! }
}

test('record stills: each mate has the record faces in the hero still view (same size, transparent)', () => {
  const faces = recordFaces()
  // A stage-up is the bright eyes-closed smile (2026-12-01), not the login reaction `shinyFound` (contempt).
  assert.deepEqual(faces, { smile: 'laugh', celebrate: 'happy' })
  const hero = CHAERIN_V2_RENDERS.hero.size
  for (const dir of ['chaerin-v2', 'seojin']) {
    for (const face of Object.values(faces)) {
      assert.deepEqual(webpSize(`../src/assets/characters/${dir}/record/${face}.webp`), [hero.width * 2, hero.height * 2])
    }
    const manifest = JSON.parse(read(`../src/assets/characters/${dir}/record/record.json`)) as { faces: unknown; size: unknown }
    assert.deepEqual(manifest.faces, faces, `${dir}: re-render the record stills after the record faces change`)
    assert.deepEqual(manifest.size, [hero.width * 2, hero.height * 2])
  }
  // The module maps both mates' faces by v2 name, from the same expression files as MatePreview.
  const stills = read('../src/features/mates/record-stills.ts')
  for (const face of Object.values(faces)) {
    assert.match(stills, new RegExp(`chaerin-v2/record/${face}\\.webp`))
    assert.match(stills, new RegExp(`seojin/record/${face}\\.webp`))
  }
  assert.match(stills, /RECORD_CELEBRATE_EXPRESSION : DEFAULT_EXPRESSION_MAPPING\.greet/)
  assert.doesNotMatch(stills, /MAPPING\.shinyFound/)
})

test('record page: the still wears the model face, and the model shows only once that face has settled', () => {
  const page = read('../src/pages/ConnectionRecordPage.tsx')
  assert.match(page, /initialExpression=\{recordFace\}/)
  assert.match(page, /stillImage=\{recordStillImage\(profile\.id, recordFace\)\}/)
  const preview = read('../src/features/mates/components/MatePreview.tsx')
  // One source for the record face (the still is rendered from it).
  assert.match(preview, /const defaultRecordExpression = recordExpressionFile\(initialExpression\)/)
  // The expression (300 ms) and its pose (500 ms) ease in after `ready`: the crossfade waits for them.
  const settle = Number(/const RECORD_FACE_SETTLE_MS = ([\d_]+)/.exec(preview)?.[1]?.replace(/_/g, '') ?? 0)
  assert.ok(settle >= 800, `settle ${settle} ms`)
  assert.match(preview, /status === 'ready' && \(!isRecord \|\| recordFaceSettled\)/)
})

test('record stage fills its column on narrow windows (not the detail page 48dvh cap)', () => {
  const rule = /\.capsule-record-mate \.mate-detail-portrait \{([^}]*)\}/.exec(read('../src/features/reports/capsule-record-card.css'))?.[1] ?? ''
  assert.match(rule, /height: 100%/)
  assert.match(rule, /max-height: none/)
})

