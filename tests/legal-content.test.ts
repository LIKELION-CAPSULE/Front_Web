import test from 'node:test'
import assert from 'node:assert/strict'
import { hasLegalContent, hasRequiredLegalTerms } from '../src/features/auth/legal-content.ts'

test('empty and draft API documents are not published account terms', () => {
  for (const content of [undefined, null, '', ' \n ', '(이용약관 본문 준비 중)', '(개인정보 처리방침 본문 준비 중)', '**이용약관 본문 준비중**', '개인정보처리방침 내용 준비 중입니다.', '(개인정보 수집 및 이용 동의 본문 준비 중)', '마케팅 정보 수신 동의 준비 중']) {
    assert.equal(hasLegalContent(content), false, String(content))
  }
})

test('every required term of GET /terms must be usable: one, two or three of them, any codes (backend 2026-11-29)', () => {
  const service = { termVersionId: 5, code: 'SERVICE', required: true, content: '서버 이용약관 전문' }
  const privacy = { termVersionId: 6, code: 'PRIVACY', required: true, content: '서버 개인정보 처리방침 전문' }
  const collection = { termVersionId: 7, code: 'PRIVACY_COLLECTION', required: true, content: '개인정보 수집 및 이용 동의 전문' }
  const marketing = { termVersionId: 8, code: 'MARKETING', required: false, content: '마케팅 정보 수신 동의 전문' }
  // Three required (today's server), two (before), one: all pass; an optional term changes nothing.
  assert.equal(hasRequiredLegalTerms([service, privacy, collection, marketing]), true)
  assert.equal(hasRequiredLegalTerms([service, privacy]), true)
  assert.equal(hasRequiredLegalTerms([service]), true)
  assert.equal(hasRequiredLegalTerms([marketing, collection, privacy, service]), true)
  // No required term, or any required one without a body / a usable version id / a code: fail (never auto-agree).
  for (const terms of [
    [], [marketing],
    [service, privacy, { ...collection, content: '' }],
    [service, privacy, { ...collection, content: '(개인정보 수집 및 이용 동의 본문 준비 중)' }],
    [service, privacy, { ...collection, termVersionId: NaN }], [service, privacy, { ...collection, termVersionId: -1 }],
    [service, privacy, { ...collection, termVersionId: undefined }], [service, privacy, { ...collection, code: ' ' }],
  ]) {
    assert.equal(hasRequiredLegalTerms(terms), false, JSON.stringify(terms))
  }
  // An optional term without a body does not block (it is not required).
  assert.equal(hasRequiredLegalTerms([service, privacy, collection, { ...marketing, content: '' }]), true)
})

test('published legal text remains authoritative even when an article mentions a service in preparation', () => {
  for (const content of ['### 제1조 (목적)\n이 약관은 서비스 이용 조건을 정합니다.', '서비스는 준비 중이며 출시 일정은 별도로 안내합니다.', '# 개인정보 처리방침\n개인정보 처리방침 본문 준비 중인 항목은 추후 공지합니다.']) {
    assert.equal(hasLegalContent(content), true, content)
  }
})

test('local dev server only: placeholder bodies pass (warned once); empty bodies and missing codes or ids still fail', async () => {
  const { devLegalTermsReady } = await import('../src/features/auth/dev-legal-terms.ts')
  const { hasLegalText } = await import('../src/features/auth/legal-content.ts')
  const service = { termVersionId: 3, code: 'SERVICE', required: true, content: '(이용약관 본문 준비 중)' }
  const privacy = { termVersionId: 4, code: 'PRIVACY', required: true, content: '(개인정보 처리방침 본문 준비 중)' }
  const placeholders = [service, privacy]
  // Flag off (production and the default): the published-body rule blocks the placeholders.
  assert.equal(hasRequiredLegalTerms(placeholders), false)
  // Flag on (the dev path): they pass, with one console warning for the session.
  const warnings: string[] = []
  assert.equal(devLegalTermsReady(placeholders, message => warnings.push(message)), true)
  assert.equal(devLegalTermsReady(placeholders, message => warnings.push(message)), true)
  assert.deepEqual(warnings, ['[dev] 약관 본문이 준비 중이라 개발 서버에서만 검사를 건너뜁니다.'])
  // Empty bodies fail with the flag on or off; so do wrong codes and version ids.
  for (const terms of [
    [service, { ...privacy, content: '' }], [service, { ...privacy, content: ' \n ' }], [service, { ...privacy, content: null }],
    [service, { ...privacy, code: '' }], [service, { ...privacy, termVersionId: 0 }], [service, { ...privacy, termVersionId: NaN }], [],
  ]) {
    assert.equal(devLegalTermsReady(terms as never, () => {}), false, JSON.stringify(terms))
    assert.equal(hasRequiredLegalTerms(terms as never), false)
  }
  assert.equal(hasLegalText('(이용약관 본문 준비 중)'), true)
  assert.equal(hasLegalText('  '), false)
})

test('the wrapper keeps the strict rule unless the dev server says otherwise', async () => {
  const { createServer } = await import('vite')
  const server = await createServer({ configFile: false, envDir: false, logLevel: 'silent', server: { middlewareMode: true, hmr: false, watch: null } })
  try {
    // A Vite dev module graph: import.meta.env.DEV is true here, as on the local dev server.
    const { legalTermsReady } = await server.ssrLoadModule('/src/features/auth/legal-terms-ready.ts')
    const published = [{ termVersionId: 3, code: 'SERVICE', required: true, content: '전문' }, { termVersionId: 4, code: 'PRIVACY', required: true, content: '전문' }]
    assert.equal(legalTermsReady(published), true)
    assert.equal(legalTermsReady([{ ...published[0], content: '(이용약관 본문 준비 중)' }, published[1]]), true)
    assert.equal(legalTermsReady([{ ...published[0], content: '' }, published[1]]), false)
  } finally { await server.close() }
})
