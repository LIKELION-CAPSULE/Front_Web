import test from 'node:test'
import assert from 'node:assert/strict'
import { expandBirthYear, formatBirthDateValue, parseBirthDateParts } from '../src/features/auth/birth-date.ts'
import { validateEmailAuth } from '../src/features/auth/email-validation.ts'
import { readSignupFields, sameFields, showReadyHint, withBirthDate } from '../src/features/auth/signup-fields.ts'

/** A form whose inputs hold the given text, like the DOM before React renders a state change into it. */
function fakeForm(values: Record<string, string>) {
  return {
    elements: {
      namedItem: (name: string) => (name in values ? { value: values[name], validity: { valid: true } } : null),
    },
  } as unknown as HTMLFormElement
}

const typed = { email: 'study@example.com', password: 'test-password', confirmPassword: 'test-password', nickname: '공부친구' }
const consents = [{ field: 'agreeTerms' as const, name: '이용약관', required: true, checked: true }]
const ready = (fields: ReturnType<typeof readSignupFields>) =>
  Object.keys(validateEmailAuth({ ...fields.values, consents }, true, fields.emailValid, '2026-12-01')).length === 0

test('a pasted birth date makes the form ready even though the inputs still hold their old text', () => {
  // The inputs are empty when BirthDateField.onChange runs: React renders the pasted parts into them afterwards.
  const stale = readSignupFields(fakeForm({ ...typed, birthYear: '', birthMonth: '', birthDay: '' }))
  assert.equal(ready(stale), false)

  const pasted = parseBirthDateParts('2002.1.3')!
  const birthDate = formatBirthDateValue(expandBirthYear(pasted.year), pasted.month, pasted.day)
  assert.equal(birthDate, '2002-01-03')
  const next = withBirthDate(stale, birthDate)
  assert.equal(next.values.birthDate, '2002-01-03')
  assert.equal(ready(next), true)
  assert.equal(sameFields(stale, next), false)
})

test('withBirthDate keeps the same object when the date did not change', () => {
  const fields = readSignupFields(fakeForm({ ...typed, birthYear: '2002', birthMonth: '01', birthDay: '03' }))
  assert.equal(withBirthDate(fields, '2002-01-03'), fields)
})

test('blur corrections (two-digit year, one-digit month and day) do not change the combined date the form reads', () => {
  const typedParts = readSignupFields(fakeForm({ ...typed, birthYear: '02', birthMonth: '1', birthDay: '3' }))
  const corrected = readSignupFields(fakeForm({ ...typed, birthYear: expandBirthYear('02'), birthMonth: '01', birthDay: '03' }))
  assert.equal(typedParts.values.birthDate, '2002-01-03')
  assert.equal(sameFields(typedParts, corrected), true)
  assert.equal(ready(withBirthDate(typedParts, '2002-01-03')), true)
})

test('the "fill in the required items" hint stays hidden when the terms failed to load or on login', () => {
  assert.equal(showReadyHint(true, true, false), true)
  assert.equal(showReadyHint(true, false, false), false)
  assert.equal(showReadyHint(true, true, true), false)
  assert.equal(showReadyHint(false, true, false), false)
})
