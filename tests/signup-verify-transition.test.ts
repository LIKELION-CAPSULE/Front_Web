import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../src/pages/LoginPage.tsx', import.meta.url), 'utf8')
const complete = source.slice(source.indexOf('async function complete('), source.indexOf('// The welcome notice'))

test('가입 인증 성공 후 이동할 때까지 인증 화면을 내리지 않는다 (가입 폼이 비치던 문제)', () => {
  assert.ok(complete.includes('async function complete('))
  assert.ok(complete.includes('navigate('))
  assert.doesNotMatch(complete, /setSignupDraft\(null\)/, 'complete()가 draft를 비우면 인증 화면이 내려가고 가입 폼이 다시 보인다')
})
