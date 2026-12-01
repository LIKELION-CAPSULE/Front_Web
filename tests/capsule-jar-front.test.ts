import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const css = read('../src/features/mates/capsule-jar/capsule-jar.css')
const scene = read('../src/features/mates/capsule-jar/capsule-jar-scene.ts')

const zIndexOf = (selector: string) => {
  const match = css.match(new RegExp(`${selector.replace('.', '\\.')}\\s*\\{[^}]*?z-index:\\s*(\\d+)`))
  assert.ok(match, `${selector} has a z-index`)
  return Number(match[1])
}

test('열리는 캡슐의 앞 층은 메이트 층 위, 캡션·툴팁 아래이고 포인터를 가로채지 않는다', () => {
  const front = zIndexOf('.capsule-jar-front')
  assert.ok(front > zIndexOf('.capsule-jar-mate'))
  assert.ok(front < zIndexOf('.capsule-jar-caption'))
  assert.match(css, /\.capsule-jar-front\s*\{[^}]*pointer-events:\s*none/)
})

test('열린 캡슐은 투명 바탕에도 합성되는 머티리얼로 그리고, 닫히면 앞 층을 비운다', () => {
  assert.match(scene, /openShader = forAlphaCanvas\(/)
  // 캔버스는 투명 바탕 렌더(앞 층용)를 위해 알파를 갖는다.
  assert.match(scene, /new WebGLRenderer\(\{[^}]*alpha: true/)
  const hide = scene.match(/function hideOpenCapsule\(\) \{[\s\S]*?\n {2}\}/)
  assert.ok(hide && /clearFront\(\)/.test(hide[0]), 'hideOpenCapsule clears the overlay')
})
