import assert from 'node:assert/strict'
import test from 'node:test'
import { mateProfile, showsAgeRating } from '../src/features/mates/catalog.ts'

// 2026-12-01: sign-up is 14+, so 전연령 / ALL is never shown; 15 and 성인 keep their mark.
test('showsAgeRating: 전연령 (all) and an unknown rating are hidden', () => {
  assert.equal(showsAgeRating('all'), false)
  assert.equal(showsAgeRating(undefined), false)
})

test('showsAgeRating: 15 and adult are shown', () => {
  assert.equal(showsAgeRating('15'), true)
  assert.equal(showsAgeRating('adult'), true)
})

test('both launch mates are 전연령, so neither shows a rating', () => {
  assert.equal(showsAgeRating(mateProfile('chaerin')?.ageRating), false)
  assert.equal(showsAgeRating(mateProfile('dohyun')?.ageRating), false)
})
