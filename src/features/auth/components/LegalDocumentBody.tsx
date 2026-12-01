import { useMemo } from 'react'
import { legalCodeForDocument, legalDocumentTitle, type LegalDocumentId } from '../data/legal-documents'
import type { TermVersion } from '@/shared/api/types'
import { useServerTerms } from '../use-server-terms'
import { parseLegalMarkdown } from '../legal-markdown'
import { hasLegalContent } from '../legal-content'
import { LegalDocumentContent } from './LegalDocumentContent'
import { FeedbackMessage } from '@/shared/ui/FeedbackMessage'
import { QuarterRingSpinner } from '@/shared/ui/QuarterRingSpinner'

/**
 * Shared legal document body shown inside the login screen's legal Dialog (LoginVariantLayout), the mobile notice's
 * legal Dialog (MobileAccessGate) and the site footer's (SiteFooter).
 * Always resolves content strictly from server terms and never falls back to landing-page copy. `terms`: the exact list a
 * consent screen shows (so the body read is the version agreed to); otherwise the login screen's, else `GET /terms`.
 */
export function LegalDocumentBody({ document, terms: given }: { document: LegalDocumentId; terms?: readonly TermVersion[] }) {
  const { terms, loading } = useServerTerms(given)
  // Any server term by its code (이용약관 SERVICE, 개인정보 처리방침 PRIVACY, 개인정보 수집 및 이용 동의 PRIVACY_COLLECTION, …).
  const code = legalCodeForDocument(document)
  const serverDocument = terms.find((term) => term.code === code)
  const title = legalDocumentTitle(document, terms)
  const raw = serverDocument?.content
  const fromServer = hasLegalContent(raw)
  const blocks = useMemo(() => (fromServer ? parseLegalMarkdown(raw ?? '') : []), [fromServer, raw])

  if (!fromServer && loading) {
    return (
      <div className="flex items-center gap-3 text-muted" role="status">
        <QuarterRingSpinner />
        <span>약관을 불러오고 있어요.</span>
      </div>
    )
  }

  if (!fromServer) {
    return (
      <FeedbackMessage tone="error">
        약관을 불러오지 못했어요. 페이지를 새로고침해 다시 시도해 주세요.
      </FeedbackMessage>
    )
  }

  return <LegalDocumentContent blocks={blocks} title={title} />
}
