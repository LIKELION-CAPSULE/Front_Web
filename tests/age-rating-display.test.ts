import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { availableMates, mateProfile, serverAgeRating } from '../src/features/mates/catalog.ts'

// 2026-12-01: sign-up is 14+, so no age rating (전연령 · 15 · 성인) is drawn on any screen. The data stays.
const walk = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name)
  return statSync(path).isDirectory() ? walk(path) : [path]
})
const uiFiles = walk('src').filter((path) => /\.(tsx|css)$/.test(path))

test('no screen code draws an age rating, whatever the rating', () => {
  const banned = [/ageRatingLabel/, /AgeRatingMark/, /showsAgeRating/, /showAgeBadge/, /mate-age-/, /mate-detail-age-badge/, /home-mate-badge--rating/, /연령 등급/, /전연령/, /15세 이용가/]
  const hits = uiFiles.flatMap((path) => {
    const source = readFileSync(path, 'utf8')
    return banned.filter((pattern) => pattern.test(source)).map((pattern) => `${path}: ${pattern}`)
  })
  assert.deepEqual(hits, [])
})

test('the rating data and the server mapping stay (only the display is gone)', () => {
  assert.equal(mateProfile('chaerin')?.ageRating, 'all')
  assert.equal(mateProfile('dohyun')?.ageRating, 'all')
  assert.deepEqual([serverAgeRating('ALL'), serverAgeRating('ADULT'), serverAgeRating('15')], ['all', 'adult', undefined])
  assert.equal(availableMates({ mates: [{ id: 2, name: '서진', ageRating: 'ADULT' }] })[0]?.ageRating, 'adult')
})
