import test from 'node:test'
import assert from 'node:assert/strict'
import { consentTerms } from '../src/features/auth/consent-terms.ts'
import { legalDocumentTitle } from '../src/features/auth/data/legal-documents.ts'
import type { TermVersion } from '../src/shared/api/types.ts'

// The account settings' 「약관·동의」 lists consentTerms(GET /terms) — the sign-up screen's list — with a 「보기」 each.
const term = (code: string, termVersionId: number, name: string | undefined, required: boolean): TermVersion => ({ code, termVersionId, name, required, content: '본문' })

test('the list is the sign-up terms: required first, then optional, in the server order', () => {
  const list = consentTerms([term('MARKETING', 8, '마케팅 정보 수신 동의', false), term('SERVICE', 5, '이용약관', true), term('PRIVACY', 6, '개인정보 처리방침', true), term('PRIVACY_COLLECTION', 7, '개인정보 수집 및 이용 동의', true)])
  assert.deepEqual(list.map(item => item.code), ['SERVICE', 'PRIVACY', 'PRIVACY_COLLECTION', 'MARKETING'])
  assert.deepEqual(list.map(item => item.required), [true, true, true, false])
})

test('each row opens its own body; a term without a name keeps its known name, one without a usable version is left out', () => {
  const list = consentTerms([term('SERVICE', 5, undefined, true), term('MARKETING', 8, undefined, false), term('BROKEN', 0, '깨진 약관', true)])
  assert.deepEqual(list.map(item => item.name), ['이용약관', '마케팅 정보 수신 동의'])
  assert.deepEqual(list.map(item => item.document), ['terms', 'term:MARKETING'])
  assert.equal(legalDocumentTitle(list[1]!.document, []), '마케팅 정보 수신 동의')
})
