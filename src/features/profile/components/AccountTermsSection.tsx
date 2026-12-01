import { useId, useMemo, useState } from 'react'
import { LegalDocumentBody } from '@/features/auth/components/LegalDocumentBody'
import { consentTerms } from '@/features/auth/consent-terms'
import { legalDocumentTitle, type LegalDocumentId } from '@/features/auth/data/legal-documents'
import { useServerTerms } from '@/features/auth/use-server-terms'
import { Button } from '@/shared/ui/Button'
import { Dialog } from '@/shared/ui/Dialog'
import { FeedbackMessage } from '@/shared/ui/FeedbackMessage'
import { QuarterRingSpinner } from '@/shared/ui/QuarterRingSpinner'

/**
 * Account settings 「약관·동의」 (user decision 2026-12-01): the terms offered at sign-up (이용약관, 개인정보 처리방침,
 * 개인정보 수집 및 이용 동의, 마케팅 정보 수신 동의 — whatever `GET /terms` lists, required ones first) with a 「보기」
 * that opens the same body as the sign-up screen and the footer. Reading only: whether this account agreed, when, and
 * withdrawing the optional 마케팅 동의 need server APIs that do not exist yet (docs/BACKEND_API.md lists API 1 only),
 * so no consent state and no switch are shown. Closing the body gives the focus back to its 「보기」.
 */
export function AccountTermsSection() {
  const id = useId()
  const { terms: served, loading, reload } = useServerTerms()
  const terms = useMemo(() => consentTerms(served), [served])
  const [open, setOpen] = useState<LegalDocumentId | null>(null)

  return (
    <section className="connection-settings-section" aria-labelledby={`${id}-title`} data-account-terms>
      <h3 id={`${id}-title`} className="connection-settings-group-title">약관·동의</h3>
      {loading ? (
        <div className="flex items-center gap-3 px-1 text-muted" role="status">
          <QuarterRingSpinner />
          <span>약관을 불러오고 있어요.</span>
        </div>
      ) : terms.length === 0 ? (
        <div className="grid justify-items-start gap-3 px-1">
          <FeedbackMessage tone="error">약관 목록을 불러오지 못했어요.</FeedbackMessage>
          <Button variant="secondary" size="sm" onClick={reload}>다시 시도</Button>
        </div>
      ) : (
        <ul className="settings-rows">
          {terms.map((term) => (
            <li key={term.code} className="settings-row settings-row--link">
              <div className="settings-row-text">
                <span className="settings-row-label">{term.name}</span>
                <p className="settings-row-hint">{term.required ? '필수' : '선택'}</p>
              </div>
              <div className="settings-row-control">
                <Button variant="secondary" size="sm" aria-haspopup="dialog" aria-label={`${term.name} 보기`}
                  onClick={() => setOpen(term.document)}>보기</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={open !== null} onClose={() => setOpen(null)} title={open ? legalDocumentTitle(open, served) : ''}
        // Wider than the 512px Dialog default for long legal text, as in the footer and on the login screen.
        className="max-w-3xl">
        {open && <LegalDocumentBody document={open} terms={served} />}
      </Dialog>
    </section>
  )
}
