import type { TermVersion } from '../../shared/api/types.ts'

/** Empty bodies and draft placeholders cannot be displayed as published account terms. */
export function hasLegalContent(content: string | null | undefined): content is string {
  if (!content?.trim()) return false
  const text = content.replace(/[\s()[\]_*#.!…]/g, '')
  // 「(이용약관 본문 준비 중)」, 「개인정보 수집 및 이용 동의 내용 준비 중입니다」…: a short title, then 「준비 중」.
  return !/^[가-힣A-Za-z]{0,30}(?:본문|내용)?준비중(?:입니다|이에요)?$/.test(text)
}

/** Any text at all — a draft placeholder too — but never an empty body. */
export function hasLegalText(content: string | null | undefined): content is string {
  return Boolean(content?.trim())
}

/**
 * Whether the required terms from `GET /terms` can be agreed to: at least one required term, and every required one
 * with a usable version id and a body (backend contract 2026-11-29: the number and codes of required terms are the
 * server's — SERVICE, PRIVACY, PRIVACY_COLLECTION now — so neither is fixed here). Never auto-agree to an undisplayed
 * required document. `acceptsContent` decides what counts as a body: published text by default (`hasLegalContent`).
 * The local dev server alone passes `hasLegalText` (legal-terms-ready.ts) while the server's bodies are placeholders.
 */
export function hasRequiredLegalTerms(
  terms: readonly TermVersion[],
  acceptsContent: (content: string | null | undefined) => boolean = hasLegalContent,
) {
  const required = terms.filter(term => term.required === true)
  return required.length >= 1 && required.every(term =>
    typeof term.code === 'string' && term.code.trim() !== '' && validTermVersionId(term.termVersionId) && acceptsContent(term.content))
}

/** A server term version id the sign-up requests can carry. */
export function validTermVersionId(id: unknown): id is number {
  return typeof id === 'number' && Number.isSafeInteger(id) && id > 0
}
