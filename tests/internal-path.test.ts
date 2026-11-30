import test from 'node:test'
import assert from 'node:assert/strict'
import { internalHref, internalUrl } from '../src/shared/lib/internal-path.ts'
import { safeReturnPath } from '../src/shared/lib/format.ts'

const normal = ['/', '/credits', '/mates/me', '/mates/3', '/connections/123', '/records?period=week#top', '/credits/invite?ref=CAP-7K2Q', '/mates/chaerin?tab=voice', '/onboarding?next=%2Fmates%2F3']
const outside = [
  'https://evil.example/x', '//evil.example', '/\\evil.example', '/\\/evil.example', 'javascript:alert(1)', 'mates/3', '',
  '/mates/3\n', '/mates/3\r', '/\t/evil.example', '/x\u0000', '/x\u001f', '/a\\b', '/%2e%2e//evil.example', '/.//evil.example',
  '/credits/../..//evil.example', ' /credits',
]

test('app paths pass unchanged; anything that can leave the site is refused (the same rule as notification links)', () => {
  for (const path of normal) {
    const url = internalUrl(path)
    assert.ok(url, path)
    assert.equal(internalHref(url), path, path)
    assert.equal(safeReturnPath(path, '/fallback'), path, path)
  }
  for (const value of outside) {
    assert.equal(internalUrl(value), null, JSON.stringify(value))
    assert.equal(safeReturnPath(value, '/fallback'), '/fallback', JSON.stringify(value))
  }
  assert.equal(safeReturnPath(null), '/credits')
  assert.equal(internalUrl(3), null)
})

test('dot segments are resolved before the result is used', () => {
  assert.equal(safeReturnPath('/credits/../mates/me', '/'), '/mates/me')
  assert.equal(safeReturnPath('/%2e/records', '/'), '/records')
})

test('sign-in screens, the OAuth callback and the API are never a return address', () => {
  for (const path of ['/login', '/login/', '/login?next=%2Fcredits', '/login/kakao-terms', '/LOGIN', '/oauth/kakao?code=x', '/api/me', '/api', '/credits/../login'])
    assert.equal(safeReturnPath(path, '/'), '/', path)
  for (const path of ['/loginfo', '/apis', '/records/login']) assert.equal(safeReturnPath(path, '/'), path, path)
})
