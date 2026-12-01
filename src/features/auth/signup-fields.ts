import { expandBirthYear, formatBirthDateValue } from './birth-date.ts'
import type { EmailAuthValues } from './email-validation.ts'

export type SignupFields = { values: Omit<EmailAuthValues, 'consents'>; emailValid: boolean }

/** The sign-up form's text fields as typed or autofilled now (the birth date as BirthDateField combines it). */
export function readSignupFields(form: HTMLFormElement): SignupFields {
  const value = (name: string) => (form.elements.namedItem(name) as HTMLInputElement | null)?.value ?? ''
  const email = form.elements.namedItem('email') as HTMLInputElement | null
  return {
    values: {
      email: value('email'),
      password: value('password'),
      confirmPassword: value('confirmPassword'),
      nickname: value('nickname'),
      birthDate: formatBirthDateValue(expandBirthYear(value('birthYear')), value('birthMonth'), value('birthDay')),
    },
    emailValid: email?.validity.valid ?? false,
  }
}

export function sameFields(a: SignupFields, b: SignupFields) {
  return a.emailValid === b.emailValid && (Object.keys(a.values) as (keyof SignupFields['values'])[]).every(key => a.values[key] === b.values[key])
}

/**
 * The fields with the birth date BirthDateField just reported. A paste fills all three parts in one go and no
 * `input` event reaches the form, and when onChange runs the three inputs still hold their old text (React updates
 * them on the next render), so the date has to come from the value itself rather than from reading the inputs.
 */
export function withBirthDate(fields: SignupFields, birthDate: string): SignupFields {
  return fields.values.birthDate === birthDate ? fields : { ...fields, values: { ...fields.values, birthDate } }
}

/** The "fill in the required items" hint under 회원가입: only while the form can be filled in (not when the terms failed to load, which has its own message). */
export function showReadyHint(signup: boolean, termsReady: boolean, ready: boolean) {
  return signup && termsReady && !ready
}
