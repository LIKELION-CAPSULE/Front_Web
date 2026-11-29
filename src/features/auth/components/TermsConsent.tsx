import { AnimatedCheckbox } from '@/shared/ui/AnimatedCheckbox'
import { FeedbackMessage } from '@/shared/ui/FeedbackMessage'
import { useId } from 'react'
import type { LegalDocumentId } from '../data/legal-documents'
import { consentFieldName, consentLabel, type ConsentTerm } from '../consent-terms'
import type { AuthErrors, AuthField } from '../email-validation'

/**
 * The email sign-up's consent checkboxes: one per term of `GET /terms` (consent-terms.ts `consentTerms`), required ones
 * first ([필수]), then optional ones ([선택]), each with 「보기」 opening that term's body.
 */
export function TermsConsent({
  terms,
  onOpenDocument,
  errors = {},
  onChange,
}: {
  terms: readonly ConsentTerm[]
  onOpenDocument: (document: LegalDocumentId) => void
  errors?: AuthErrors
  onChange?: (field: AuthField) => void
}) {
  const id = useId()
  return (
    <fieldset className="relative min-w-0 space-y-4 py-2">
      <legend className="sr-only">약관 동의</legend>
      <div aria-hidden="true" className="flex items-center gap-3 type-label text-subtle">
        <span className="h-px flex-1 bg-divider" />
        약관 동의
        <span className="h-px flex-1 bg-divider" />
      </div>
      {terms.map((term) => {
        const name = consentFieldName(term.code) as AuthField
        const errorId = `${id}-${name}-error`
        return (
          <div key={term.code}>
            <div className="flex items-start justify-between gap-3">
              <label className="flex min-h-11 min-w-0 cursor-pointer items-center gap-2.5 type-body-compact text-muted">
                <AnimatedCheckbox
                  name={name}
                  required={term.required}
                  aria-invalid={!!errors[name] || undefined}
                  aria-describedby={errors[name] ? errorId : undefined}
                  onChange={() => onChange?.(name)}
                />
                <span>
                  <span className={term.required ? 'mr-1 text-text-accent' : 'mr-1 text-subtle'}>{term.required ? '[필수]' : '[선택]'}</span>{' '}
                  {consentLabel(term.name)}
                </span>
              </label>
              <button
                type="button"
                aria-label={`${term.name} 보기`}
                onClick={() => onOpenDocument(term.document)}
                className="min-h-11 shrink-0 px-2 text-caption leading-5 text-muted underline underline-offset-4 transition-colors hover:text-ink"
              >
                보기
              </button>
            </div>
            {errors[name] && <FeedbackMessage id={errorId} tone="error">{errors[name]}</FeedbackMessage>}
          </div>
        )
      })}
    </fieldset>
  )
}
