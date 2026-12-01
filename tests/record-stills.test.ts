import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CUBISM_TO_V2_EXPRESSION } from '../src/features/mate-render/expression-map.ts'
import { CHAERIN_V2_RENDERS } from '../src/features/mate-render/aliving-view.ts'
import { recallCallBackground, rememberCallBackground, sceneBackgroundUrl } from '../src/features/mates/call-scene-background.ts'
import { MATES } from '../src/features/mates/mate-registry.ts'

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
  for (const dir of MATES.map(mate => mate.stills)) {
    for (const face of Object.values(faces)) {
      assert.deepEqual(webpSize(`../src/assets/characters/${dir}/record/${face}.webp`), [hero.width * 2, hero.height * 2])
    }
    const manifest = JSON.parse(read(`../src/assets/characters/${dir}/record/record.json`)) as { faces: unknown; size: unknown }
    assert.deepEqual(manifest.faces, faces, `${dir}: re-render the record stills after the record faces change`)
    assert.deepEqual(manifest.size, [hero.width * 2, hero.height * 2])
  }
  // The module finds every registry mate's faces by v2 name in its stills folder, from the same expression files as MatePreview.
  const stills = read('../src/features/mates/record-stills.ts')
  assert.match(stills, /'\.\.\/\.\.\/assets\/characters\/\*\/record\/\*\.webp', '\.\.\/\.\.\/assets\/characters\/\*\/record\/\*\/\*\.webp'/)
  assert.match(stills, /lookupRecordStill\(RECORD_FILES, mateId, name, outfit\)/)
  const lookup = read('../src/features/mates/call-still-lookup.ts')
  assert.match(lookup, /const folder = mateConfig\(mateId\)\?\.stills/)
  assert.match(stills, /RECORD_CELEBRATE_EXPRESSION : DEFAULT_EXPRESSION_MAPPING\.greet/)
  assert.doesNotMatch(stills, /MAPPING\.shinyFound/)
})

test('record page: the still wears the model face, and the model shows only once that face has settled', () => {
  const page = read('../src/pages/ConnectionRecordPage.tsx')
  assert.match(page, /initialExpression=\{recordFace\}/)
  assert.match(page, /stillImage=\{recordStillImage\(profile\.id, recordFace, outfit\)\}/)
  assert.match(page, /outfit=\{outfit\}/)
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

test('record stage: only the scene dissolves into the page, the mate (still and model) is never masked', () => {
  // A masked mate went see-through from the right 58% / the bottom 30%; against a bright scene the room showed through
  // her arm and shoulder (2026-12-01). The edge is the scene's job, and a page-coloured shade eases her feet.
  const css = read('../src/features/reports/capsule-record-card.css').replace(/\/\*[\s\S]*?\*\//g, '')
  const masked = [...css.matchAll(/([^{}]+)\{[^{}]*\bmask-image:[^{}]*\}/g)].map((m) => m[1]!.trim())
  assert.ok(masked.length >= 2, 'the scene keeps its dissolve (wide and narrow)')
  for (const selector of masked) {
    assert.doesNotMatch(selector, /:not\(|mate-detail-fallback|mate-detail-live2d-slot/, selector)
    assert.match(selector, /desktop-mate-bg-img/, selector)
    assert.match(selector, /mate-scene-bg-shade/, selector)
  }
  // The shade over her feet is the page colour, over the mate and under the closing line (z-index 3).
  const feet = /\.capsule-record-mate::after \{([^}]*)\}/.exec(css)?.[1] ?? ''
  assert.match(feet, /z-index: 2/)
  assert.match(feet, /var\(--color-canvas\)/)
})

test('call scene background: kept per connection, only http(s) addresses, storage failures are harmless', () => {
  const map = new Map<string, string>()
  const storage = { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => { map.set(key, value) } }
  rememberCallBackground('41', 'https://cdn.example.com/bg/ep02.webp', storage)
  assert.equal(recallCallBackground('41', storage), 'https://cdn.example.com/bg/ep02.webp')
  assert.equal(recallCallBackground('42', storage), undefined)
  rememberCallBackground('43', undefined, storage)
  rememberCallBackground('44', 'javascript:alert(1)', storage)
  assert.equal(recallCallBackground('43', storage), undefined)
  assert.equal(recallCallBackground('44', storage), undefined)
  assert.equal(sceneBackgroundUrl('/src/assets/worlds/chaerin/ep02-landscape.webp', 'http://127.0.0.1:5241'), 'http://127.0.0.1:5241/src/assets/worlds/chaerin/ep02-landscape.webp')
  assert.equal(sceneBackgroundUrl('data:image/png;base64,AA', 'https://capsule.ai.kr'), undefined)
  const broken = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('denied') } }
  assert.doesNotThrow(() => rememberCallBackground('41', 'https://cdn.example.com/a.webp', broken))
  assert.equal(recallCallBackground('41', broken), undefined)
  assert.equal(recallCallBackground('41', undefined), undefined)
})

test('record page: the scene of the call behind the mate (16 · 17), the usual room when it is missing or fails', () => {
  // Remembered where every start / resume response is installed (/end clears the visuals; 22 · 23 have no background).
  assert.match(read('../src/features/demo/DemoProvider.tsx'), /rememberCallBackground\(active\.id, adapt\.connectionBackground\(dto\)\)/)
  const page = read('../src/pages/ConnectionRecordPage.tsx')
  assert.match(page, /const sceneBackground = recallCallBackground\(String\(record\.id\)\)/)
  assert.match(page, /sceneBackground=\{sceneBackground\}/)
  const preview = read('../src/features/mates/components/MatePreview.tsx')
  // The scene first, then the room; a failed picture is skipped (the room stays the fallback).
  assert.match(preview, /\[sceneBackground, roomBackground\]\.find\(/)
  assert.match(preview, /!failedBackgrounds\.includes\(url!\)/)
  // The scene as drawn (no blur, no overall tint, 2026-12-01 V2): only toward the card and under the closing line it
  // darkens, and only on the record page.
  const css = read('../src/features/reports/capsule-record-card.css')
  assert.doesNotMatch(css, /mate-scene-bg-img[^}]*filter/)
  const shade = /\.capsule-record-mate \.mate-scene-bg-shade \{([^}]*)\}/.exec(css)?.[1] ?? ''
  assert.match(shade, /linear-gradient\(90deg, transparent 52%/)
  assert.match(shade, /linear-gradient\(180deg, transparent 58%/)
})
