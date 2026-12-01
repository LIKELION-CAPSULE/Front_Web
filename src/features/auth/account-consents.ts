import type { ConsentTerm } from './consent-terms.ts'

/**
 * What the account settings' 「약관」 tab knows about this account's agreements. The server shape is adapted into this in
 * ONE place (backend/consents-port.ts); everything here and in the UI only sees these types.
 */
export type ConsentRecord = {
  code: string
  agreed: boolean
  /** ISO time of the agreement, when the server says. */
  agreedAt?: string
  /** ISO time of the last withdrawal, when the server says. */
  withdrawnAt?: string
  /** The version agreed to. */
  termVersionId?: number
}
export type ConsentsPort = {
  load: () => Promise<readonly ConsentRecord[]>
  /** An optional term only. `termVersionId`: the version being agreed to (the current one). Resolves with the new record. */
  set: (code: string, agreed: boolean, termVersionId: number) => Promise<ConsentRecord>
}

/**
 * Whether the account settings use the consent API at all. The API does not exist on the real backend yet
 * (docs/BACKEND_API.md §7), so it is off in production until `VITE_ACCOUNT_CONSENTS_API=on` is set; the local mock
 * (development with `VITE_DATA_SOURCE` not `api`) answers it, so the UI can be built and checked there.
 */
export function consentsApiEnabled(env: { DEV?: boolean; VITE_DATA_SOURCE?: string; VITE_ACCOUNT_CONSENTS_API?: string }): boolean {
  if (env.VITE_ACCOUNT_CONSENTS_API === 'on') return true
  if (env.VITE_ACCOUNT_CONSENTS_API === 'off') return false
  return env.DEV === true && env.VITE_DATA_SOURCE !== 'api'
}

/** A failed read that means the server has no such API (as opposed to a hiccup): the tab then stays read-only. */
export function consentsUnsupported(error: unknown): boolean {
  const status = typeof error === 'object' && error !== null && 'status' in error ? (error as { status: unknown }).status : undefined
  return status === 404 || status === 405 || status === 501
}

/** `2026-11-29` (Seoul time, whatever the machine's zone) from an ISO time; `undefined` when it is not a time. */
export function consentDate(iso: string | undefined): string | undefined {
  const time = iso ? Date.parse(iso) : NaN
  if (!Number.isFinite(time)) return undefined
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(time))
  return parts
}

export type ConsentView = {
  /** The 「필수」/「선택」 + state line under the term's name. */
  text: string
  /** Agreed now (the optional term's switch is on). */
  agreed: boolean
  /** Required terms cannot be withdrawn: shown locked, without a switch. */
  locked: boolean
}

/**
 * One term's row: 「필수 · 동의함 · 2026-11-29」 (locked), 「선택 · 동의함 · 2026-11-29」, 「선택 · 동의 안 함」,
 * 「선택 · 철회함 · 2026-12-01」. A required term the server does not show as agreed says 「동의 내역을 확인하지 못했어요」
 * rather than claiming either way; an optional term without a record is 「동의 안 함」.
 */
export function consentView(term: Pick<ConsentTerm, 'required'>, record: ConsentRecord | undefined): ConsentView {
  const kind = term.required ? '필수' : '선택'
  const parts = (...items: (string | undefined)[]) => items.filter(Boolean).join(' · ')
  if (record?.agreed) return { text: parts(kind, '동의함', consentDate(record.agreedAt)), agreed: true, locked: term.required }
  if (term.required) return { text: parts(kind, '동의 내역을 확인하지 못했어요'), agreed: false, locked: true }
  const withdrawn = consentDate(record?.withdrawnAt)
  return { text: withdrawn ? parts(kind, '철회함', withdrawn) : parts(kind, '동의 안 함'), agreed: false, locked: false }
}
