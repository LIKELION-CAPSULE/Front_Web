import type { TermVersion } from '../../../shared/api/types.ts'

/**
 * A legal document the legal modal can open: the two the footer and the mobile notice link to (`terms` = server code
 * `SERVICE`, `privacy` = `PRIVACY`), or any other server term by its code (`term:PRIVACY_COLLECTION`,
 * `term:MARKETING`). Consent screens list whatever `GET /terms` returns, so a new term opens without code changes.
 */
export type LegalDocumentId = 'terms' | 'privacy' | `term:${string}`

/** Labels only. Account consent must display the server version, never the landing-page copy. */
export const legalDocuments = {
  terms: { title: '이용약관' },
  privacy: { title: '개인정보 처리방침' },
}

/** Fallback names when the server sends a term without one. */
const FALLBACK_NAMES: Record<string, string> = {
  SERVICE: legalDocuments.terms.title,
  PRIVACY: legalDocuments.privacy.title,
  PRIVACY_COLLECTION: '개인정보 수집 및 이용 동의',
  MARKETING: '마케팅 정보 수신 동의',
}

/** The legal modal's document for a server term code. */
export function legalDocumentForCode(code: string): LegalDocumentId {
  if (code === 'SERVICE') return 'terms'
  if (code === 'PRIVACY') return 'privacy'
  return `term:${code}`
}

/** The server term code a legal modal document shows. */
export function legalCodeForDocument(document: LegalDocumentId): string {
  if (document === 'terms') return 'SERVICE'
  if (document === 'privacy') return 'PRIVACY'
  return document.slice('term:'.length)
}

/** A term's display name: the server's, else a known fallback, else its code. */
export function legalTermName(code: string, name?: string | null): string {
  return name?.trim() || FALLBACK_NAMES[code] || code
}

/** The legal modal's title for a document: the server's name when the list has it. */
export function legalDocumentTitle(document: LegalDocumentId, terms: readonly TermVersion[] = []): string {
  const code = legalCodeForDocument(document)
  if (document === 'terms' || document === 'privacy') return legalDocuments[document].title
  return legalTermName(code, terms.find(term => term.code === code)?.name)
}
