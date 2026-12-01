import assert from 'node:assert/strict'
import test from 'node:test'
import { creditFirstPageLanded, creditMoreFailed, creditMoreLanded, creditMoreLoading, type CreditActivityState, type CreditEntry, type CreditPage } from '../src/features/credits/credits-data.ts'

const entry = (id: string): CreditEntry => ({ id, at: Number(id), title: id, kind: 'attendance', change: 10, balance: null })
const page = (ids: string[], nextCursor: string | null): CreditPage => ({ entries: ids.map(entry), nextCursor })
const ids = (state: CreditActivityState | null) => state?.entries.map(value => value.id)
const KEY = 'ALL:0'
// Coming back to 내 크레딧: the kept first page shows (the hook's `list` is still null) while page 1 is read again.
const kept: CreditActivityState = { key: KEY, entries: page(['9', '8'], 'c8').entries, nextCursor: 'c8', error: null, more: 'idle', pages: 1 }

// Production bug (review 2026-12-02): 「더 보기」 on the kept page wrote into a list that was not there yet (dropped), or
// the background first page landed after it and replaced everything (page 2 gone).
test('「더 보기」 on the kept page: page 2 is appended, and the refreshed page 1 joins instead of replacing it', () => {
  let list: CreditActivityState | null = null
  list = creditMoreLoading(list, kept)
  assert.equal(list.more, 'loading')
  list = creditMoreLanded(list, KEY, 'c8', page(['7', '6'], 'c6'))
  assert.deepEqual(ids(list), ['9', '8', '7', '6'])
  assert.equal(list?.nextCursor, 'c6')
  assert.equal(list?.pages, 2)
  // The background first page (a new entry at the top) lands afterwards.
  list = creditFirstPageLanded(list, KEY, page(['10', '9'], 'c9'))
  assert.deepEqual(ids(list), ['10', '9', '8', '7', '6'])
  assert.equal(list.nextCursor, 'c6')
})

test('the refreshed page 1 landing while 「더 보기」 is on its way keeps its cursor, so page 2 still appends', () => {
  let list: CreditActivityState | null = creditMoreLoading(null, kept)
  list = creditFirstPageLanded(list, KEY, page(['10', '9'], 'c9'))
  assert.deepEqual(ids(list), ['10', '9', '8'])
  assert.equal(list.more, 'loading')
  list = creditMoreLanded(list, KEY, 'c8', page(['7'], null))
  assert.deepEqual(ids(list), ['10', '9', '8', '7'])
  assert.equal(list?.nextCursor, null)
})

test('a first page alone is the list; another request\'s answer or a moved cursor changes nothing', () => {
  const first = creditFirstPageLanded(null, KEY, page(['9', '8'], 'c8'))
  assert.deepEqual(first, kept)
  assert.deepEqual(ids(creditFirstPageLanded(first, KEY, page(['10', '9'], 'c9'))), ['10', '9'])
  const other = creditFirstPageLanded(null, 'SPEND:0', page(['5'], null))
  assert.equal(creditMoreLanded(other, KEY, 'c8', page(['7'], null)), other)
  assert.equal(creditMoreLanded(first, KEY, 'old', page(['7'], null)), first)
  assert.equal(creditMoreFailed(creditMoreLoading(first, first), KEY, 'c8')?.more, 'error')
  assert.equal(creditMoreFailed(first, KEY, 'old'), first)
})
