import { AnimatedCheckbox } from '@/shared/ui/AnimatedCheckbox'
import { FeedbackMessage } from '@/shared/ui/FeedbackMessage'
import { useEffect, useId, useRef } from 'react'
import type { LegalDocumentId } from '../data/legal-documents'
import {
  allConsentState,
  consentAllHint,
  consentFieldName,
  consentLabel,
  setConsent,
  toggleAllConsent,
  type ConsentChecks,
  type ConsentTerm,
} from '../consent-terms'
import type { AuthErrors, AuthField } from '../email-validation'

/**
 * 「전체 동의」 (email sign-up and the Kakao consent screen share it): a real checkbox on the soft fill, checked when every
 * listed term is, `indeterminate` (announced as mixed) when only some are. Toggling it is the caller's job (`onToggle`,
 * normally `toggleAllConsent`): everything on, or — when everything was on — everything off.
 */
export function ConsentAllRow({
  checks,
  terms,
  onToggle,
}: {
  checks: ConsentChecks
  terms: readonly ConsentTerm[]
  onToggle: () => void
}) {
  const hintId = useId()
  const ref = useRef<HTMLInputElement>(null)
  const state = allConsentState(checks, terms)
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = state === 'mixed'
  }, [state])
  return (
    <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-control bg-surface px-4 py-2">
      <AnimatedCheckbox ref={ref} checked={state === true} aria-describedby={hintId} onChange={onToggle} />
      <span className="min-w-0">
        <span className="block type-body font-semibold text-ink">전체 동의</span>
        <span id={hintId} className="block type-caption text-subtle">{consentAllHint(terms)}</span>
      </span>
    </label>
  )
}

/** One term's checkbox text: the [필수] (accent) / [선택] marker, then 「이용약관 동의」. Shared by the email sign-up and the Kakao consent screen. */
export function ConsentTermLabel({ term }: { term: Pick<ConsentTerm, 'name' | 'required'> }) {
  return (
    <span>
      <span className={term.required ? 'mr-1 text-text-accent' : 'mr-1 text-subtle'}>{term.required ? '[필수]' : '[선택]'}</span>{' '}
      {consentLabel(term.name)}
    </span>
  )
}

/**
 * The email sign-up's consent checkboxes: 「전체 동의」 on top, then one checkbox per term of `GET /terms`
 * (consent-terms.ts `consentTerms`), required ones first ([필수]), then optional ones ([선택]), each with 「보기」
 * opening that term's body. The checks are controlled here but every term's input keeps its `name`, so the form
 * still submits (and validates) them as before; `onChange(field)` tells the form which field changed (to clear its error).
 */
export function TermsConsent({
  terms,
  checks,
  onChecksChange,
  onOpenDocument,
  errors = {},
  onChange,
}: {
  terms: readonly ConsentTerm[]
  checks: ConsentChecks
  onChecksChange: (checks: ConsentChecks) => void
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
      {terms.length > 0 && (
        <ConsentAllRow
          checks={checks}
          terms={terms}
          onToggle={() => {
            onChecksChange(toggleAllConsent(checks, terms))
            for (const term of terms) onChange?.(consentFieldName(term.code) as AuthField)
          }}
        />
      )}
      <div className="space-y-1 px-4">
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
                    checked={checks[term.code] === true}
                    aria-invalid={!!errors[name] || undefined}
                    aria-describedby={errors[name] ? errorId : undefined}
                    onChange={(event) => {
                      onChecksChange(setConsent(checks, term.code, event.currentTarget.checked))
                      onChange?.(name)
                    }}
                  />
                  <ConsentTermLabel term={term} />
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
      </div>
    </fieldset>
  )
}
