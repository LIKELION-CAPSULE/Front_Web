import type { TermVersion } from '../../shared/api/types.ts'
import { legalDocumentForCode, legalTermName, type LegalDocumentId } from './data/legal-documents.ts'
import { validTermVersionId } from './legal-content.ts'
import type { ConsentValue } from './email-validation.ts'

/**
 * One term on a consent screen (카카오 첫 가입, 이메일 회원가입): the legal modal document it opens, the server version id it
 * sends, its name and whether it is required. The list is `GET /terms` as is — required ones first, then optional ones
 * (MARKETING), each in the server's order — so a new term (PRIVACY_COLLECTION, 2026-11-29) shows without code changes.
 */
export type ConsentTerm = { document: LegalDocumentId; code: string; termVersionId: number; name: string; required: boolean }
/** Checked terms by code. */
export type ConsentChecks = Readonly<Record<string, boolean>>

export const NO_CONSENT: ConsentChecks = {}

/** The terms to show, in screen order. A term without a code or a usable version id is not offered. */
export function consentTerms(terms: readonly TermVersion[]): ConsentTerm[] {
  const usable = terms.flatMap((term): ConsentTerm[] => {
    const code = term.code?.trim()
    if (!code || !validTermVersionId(term.termVersionId)) return []
    return [{ document: legalDocumentForCode(code), code, termVersionId: term.termVersionId, name: legalTermName(code, term.name), required: term.required === true }]
  })
  return [...usable.filter(term => term.required), ...usable.filter(term => !term.required)]
}

/** The form field of a term's checkbox (이용약관 and 개인정보 처리방침 keep their earlier names). */
export function consentFieldName(code: string): string {
  if (code === 'SERVICE') return 'agreeTerms'
  if (code === 'PRIVACY') return 'agreePrivacy'
  return `agree-${code}`
}

/** 「전체 동의」: on only when every listed term (optional ones too) is checked; `mixed` when some are. */
export function allConsentState(checks: ConsentChecks, terms: readonly ConsentTerm[]): boolean | 'mixed' {
  const count = terms.filter(term => checks[term.code]).length
  if (terms.length > 0 && count === terms.length) return true
  return count === 0 ? false : 'mixed'
}

/** 「전체 동의」 toggled: turns every listed term on, or (when all were on) off. */
export function toggleAllConsent(checks: ConsentChecks, terms: readonly ConsentTerm[]): ConsentChecks {
  const next = allConsentState(checks, terms) !== true
  return { ...checks, ...Object.fromEntries(terms.map(term => [term.code, next])) }
}

/** 「전체 동의」 helper line: names what it covers — optional terms exist only when the server lists some. */
export function consentAllHint(terms: readonly ConsentTerm[]): string {
  return terms.some(term => !term.required) ? '필수·선택 약관에 모두 동의해요.' : '필수 약관에 모두 동의해요.'
}

/** One term's checkbox changed: the checks with that term set (the others, and 「전체 동의」 derived from them, follow). */
export function setConsent(checks: ConsentChecks, code: string, checked: boolean): ConsentChecks {
  return { ...checks, [code]: checked }
}

/** The terms as the sign-up form check takes them (email-validation.ts `validateEmailAuth`): field, name, required, checked. */
export function consentValues(checks: ConsentChecks, terms: readonly ConsentTerm[]): ConsentValue[] {
  return terms.map(term => ({ field: consentFieldName(term.code) as ConsentValue['field'], name: term.name, required: term.required, checked: checks[term.code] === true }))
}

/** Whether every required term is checked (and there is at least one). */
export function requiredConsentGiven(checks: ConsentChecks, terms: readonly ConsentTerm[]): boolean {
  const required = terms.filter(term => term.required)
  return required.length > 0 && required.every(term => checks[term.code])
}

/** 「동의하고 시작하기」 is enabled only with readable terms, every required term checked, and nothing in flight. */
export function canSubmitConsent(input: { checks: ConsentChecks; terms: readonly ConsentTerm[]; termsReady: boolean; busy: boolean }): boolean {
  return input.termsReady && !input.busy && requiredConsentGiven(input.checks, input.terms)
}

/** The version ids of every term the person checked (required and optional), in screen order: the sign-up body's `agreedTermVersionIds`. */
export function agreedTermVersionIds(checks: ConsentChecks, terms: readonly ConsentTerm[]): number[] {
  return terms.filter(term => checks[term.code]).map(term => term.termVersionId)
}

/** A term's name without a trailing 「동의」 (「개인정보 수집 및 이용 동의」 → 「개인정보 수집 및 이용」). */
export function consentSubject(name: string): string {
  return name.replace(/\s*동의$/, '').trim() || name
}

/** The checkbox text: 「이용약관 동의」, 「개인정보 수집 및 이용 동의」 (never 「… 동의 동의」). */
export function consentLabel(name: string): string {
  return `${consentSubject(name)} 동의`
}

/** The missing-consent message: 「이용약관에 동의해 주세요.」, 「개인정보 수집 및 이용에 동의해 주세요.」 */
export function consentRequiredMessage(name: string): string {
  return `${consentSubject(name)}에 동의해 주세요.`
}
