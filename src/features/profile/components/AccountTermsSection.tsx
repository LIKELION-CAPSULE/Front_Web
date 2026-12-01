import { useId, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { LegalDocumentBody } from '@/features/auth/components/LegalDocumentBody'
import { consentTerms } from '@/features/auth/consent-terms'
import { legalDocumentTitle, type LegalDocumentId } from '@/features/auth/data/legal-documents'
import { useServerTerms } from '@/features/auth/use-server-terms'
import { consentView } from '@/features/auth/account-consents'
import { Button } from '@/shared/ui/Button'
import { Dialog } from '@/shared/ui/Dialog'
import { FeedbackMessage } from '@/shared/ui/FeedbackMessage'
import { useAccountConsents } from '../use-account-consents'
import { Switch } from './ConnectionSettingsPanel'
import { AccountTermsSkeleton } from './AccountSettingsSkeleton'

/**
 * Account settings 「약관」 tab (user decisions 2026-12-01): the terms offered at sign-up (이용약관, 개인정보 처리방침,
 * 개인정보 수집 및 이용 동의, 마케팅 정보 수신 동의 — whatever `GET /terms` lists, required ones first), each with a 「보기」
 * that opens the same body as the sign-up screen and the footer. Closing the body gives the focus back to its 「보기」.
 * With the consent API (use-account-consents.ts; proposed, off on the real backend until it exists) each row also says
 * whether this account agreed and when; a required term reads 「필수 · 동의함」 and is locked, an optional one (마케팅)
 * has a switch to withdraw or agree again. Without it the rows only say 「필수」/「선택」 (no claim that it was agreed).
 */
export function AccountTermsSection() {
  const id = useId()
  const { terms: served, loading, reload } = useServerTerms()
  const terms = useMemo(() => consentTerms(served), [served])
  const [open, setOpen] = useState<LegalDocumentId | null>(null)
  const consents = useAccountConsents()

  return (
    <section className="connection-settings-section" aria-labelledby={`${id}-title`} data-account-terms>
      {/* The tab's own title (「약관」) is above; this names the region for screen readers. */}
      <h3 id={`${id}-title`} className="sr-only">약관·동의</h3>
      <p className="connection-settings-note">
        {consents.status === 'ready' || consents.status === 'loading'
          ? '가입할 때 안내된 약관이에요. 동의한 내역을 확인하고, 선택 약관은 언제든 바꿀 수 있어요.'
          : '가입할 때 안내된 약관을 다시 볼 수 있어요.'}
      </p>
      {consents.status === 'error' && (
        <div className="grid justify-items-start gap-3 px-1">
          <FeedbackMessage tone="error">동의 내역을 불러오지 못했어요.</FeedbackMessage>
          <Button variant="secondary" size="sm" aria-label="동의 내역 다시 불러오기" onClick={consents.retry}>다시 시도</Button>
        </div>
      )}
      {loading ? (
        <>
          <span className="sr-only" role="status">약관을 불러오고 있어요.</span>
          <AccountTermsSkeleton />
        </>
      ) : terms.length === 0 ? (
        <div className="grid justify-items-start gap-3 px-1">
          <FeedbackMessage tone="error">약관 목록을 불러오지 못했어요.</FeedbackMessage>
          <Button variant="secondary" size="sm" aria-label="약관 목록 다시 불러오기" onClick={reload}>다시 시도</Button>
        </div>
      ) : (
        <>
        <ul className="settings-rows">
          {terms.map((term) => {
            const rowId = `${id}-${term.code}`
            const view = consents.status === 'ready' ? consentView(term, consents.records[term.code]) : null
            const hint = view?.text ?? (consents.status === 'loading' ? `${term.required ? '필수' : '선택'} · 동의 내역 확인 중` : term.required ? '필수' : '선택')
            return (
              <li key={term.code} className="settings-row settings-row--link">
                <div className="settings-row-text">
                  <span id={rowId} className="settings-row-label">{term.name}</span>
                  <p id={`${rowId}-hint`} className="settings-row-hint">{hint}</p>
                </div>
                <div className="settings-row-control">
                  {/* The switch comes first so every row's 「보기」 stays at the right edge (required rows have none). */}
                  {view && !view.locked && consents.status === 'ready' && (
                    <Switch labelledBy={rowId} describedBy={`${rowId}-hint`} checked={view.agreed}
                      disabled={consents.pending !== null} onChange={(next) => consents.toggle(term, next)} />
                  )}
                  <Button variant="secondary" size="sm" aria-haspopup="dialog" aria-label={`${term.name} 보기`}
                    onClick={() => setOpen(term.document)}>보기</Button>
                </div>
              </li>
            )
          })}
        </ul>
        {consents.status === 'ready' && consents.error && <FeedbackMessage tone="error">{consents.error}</FeedbackMessage>}
        </>
      )}
      {/* Outside the tab's panel (whose styles and `hidden` would reach it), as the report dialog is. */}
      {createPortal(
        <Dialog open={open !== null} onClose={() => setOpen(null)} title={open ? legalDocumentTitle(open, served) : ''}
          // Wider than the 512px Dialog default for long legal text, as in the footer and on the login screen.
          className="max-w-3xl">
          {open && <LegalDocumentBody document={open} terms={served} />}
        </Dialog>,
        document.body,
      )}
    </section>
  )
}
