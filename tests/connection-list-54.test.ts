import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import type { ConnectionListResponse } from '../src/shared/api/types.ts'
import { connectionPage, type ConnectionPageView, type RecordsConnectionView } from '../src/features/backend/records-adapters.ts'
import {
  CONNECTION_PAGE_SIZE,
  connectionListKey,
  connectionListRequest,
  connectionPageKey,
  keptConnectionPages,
  mergeConnections,
  readConnectionPages,
} from '../src/features/backend/connection-list.ts'
import { connectionRecord, dayCardOutcome, dayListRecords, isDayRecord, type RecordsMate } from '../src/features/records/records-source.ts'
import { capsulesFromConnections, listCapsules } from '../src/features/mates/my-mates-source.ts'
import { LocalBetaStore, LOCAL_CHARACTER_ID } from '../src/features/local-demo/store.ts'
import { businessDay } from '../src/shared/lib/format.ts'

// 54 끝난 연결 목록 (2026-12-01): the adapter, paging, 내 기록's day list and 내 메이트's 「전체 보기」.

const iso = (value: string) => new Date(`${value}+09:00`).toISOString()
const item = (id: number, mateId: number, start: string, minutes: number) => ({
  connectionId: id, mateId, mateName: mateId === 4 ? '채린' : '서도현', startedAt: iso(start),
  endedAt: new Date(Date.parse(iso(start)) + minutes * 60_000).toISOString(), connectedSeconds: minutes * 60, presentSeconds: minutes * 30,
})
const view = (id: number, mateId: number, start: string, minutes: number): RecordsConnectionView => connectionPage({ connections: [item(id, mateId, start, minutes)] }).connections[0]!

test('54 adapter: the real item shape, newest start first, the cursor as a string', () => {
  const page = connectionPage({
    connections: [item(273, 4, '2026-11-29T20:00:00', 40), item(300, 4, '2026-11-30T21:30:00', 50), item(280, 4, '2026-11-30T09:00:00', 30)],
    nextCursor: 'abc',
  })
  assert.deepEqual(page.connections.map(value => value.connectionId), ['300', '280', '273'])
  assert.equal(page.nextCursor, 'abc')
  const first = page.connections[0]!
  assert.deepEqual(
    { mateId: first.mateId, mateName: first.mateName, connectedSeconds: first.connectedSeconds, presentSeconds: first.presentSeconds, startedAt: first.startedAt },
    { mateId: 4, mateName: '채린', connectedSeconds: 3000, presentSeconds: 1500, startedAt: Date.parse(iso('2026-11-30T21:30:00')) },
  )
  assert.equal(connectionPage({ connections: [], nextCursor: 42 }).nextCursor, '42')
  assert.equal(connectionPage({ connections: [], nextCursor: '  ' }).nextCursor, null)
  assert.equal(connectionPage({ connections: [] }).nextCursor, null)
})

test('54 adapter: a malformed item is left out, a malformed answer fails, the same connection counts once', () => {
  const good = item(1, 4, '2026-11-30T10:00:00', 30)
  const page = connectionPage({
    connections: [
      good,
      { ...good }, // the same connection twice
      { ...item(2, 4, '2026-11-30T11:00:00', 30), connectionId: 0 },
      { ...item(3, 4, '2026-11-30T12:00:00', 30), mateId: undefined },
      { ...item(4, 4, '2026-11-30T13:00:00', 30), startedAt: undefined },
      { ...item(5, 4, '2026-11-30T14:00:00', 30), startedAt: iso('2026-11-30T15:00:00') }, // starts after it ended
      { ...item(6, 4, '2026-11-30T15:00:00', 30), connectedSeconds: -1 },
      // The episode `Item` the OpenAPI document shows by a name clash.
      { code: 'EP01', title: '첫 만남' } as unknown as ConnectionListResponse['connections'] extends (infer T)[] | undefined ? T : never,
      null as unknown as NonNullable<ConnectionListResponse['connections']>[number],
      { ...item(7, 4, '2026-11-30T16:00:00', 30), presentSeconds: undefined, mateName: null },
    ],
    nextCursor: null,
  })
  assert.deepEqual(page.connections.map(value => value.connectionId), ['7', '1'])
  assert.equal(page.connections[0]!.presentSeconds, 0)
  assert.equal(page.connections[0]!.mateName, '')
  for (const broken of [null, undefined, {}, { connections: 'nope' }] as unknown[]) {
    assert.throws(() => connectionPage(broken as ConnectionListResponse), { status: 502 })
  }
})

test('the query: one id by mateId, several without it (the others left out here)', () => {
  const one = connectionListRequest({ serverIds: [4], date: '2026-11-30' })
  assert.deepEqual(one.query, { mateId: 4, date: '2026-11-30', size: CONNECTION_PAGE_SIZE })
  const two = connectionListRequest({ serverIds: [2, 3] })
  assert.deepEqual(two.query, { size: CONNECTION_PAGE_SIZE })
  assert.equal(two.keep(view(1, 3, '2026-11-30T10:00:00', 30)), true)
  assert.equal(two.keep(view(2, 9, '2026-11-30T10:00:00', 30)), false)
  // The key holds the account, the version, the ids (in any order) and the day.
  assert.equal(connectionListKey(7, 3, { serverIds: [3, 2] }), connectionListKey(7, 3, { serverIds: [2, 3] }))
  assert.notEqual(connectionListKey(7, 3, { serverIds: [4] }), connectionListKey(8, 3, { serverIds: [4] }))
  assert.notEqual(connectionListKey(7, 3, { serverIds: [4] }), connectionListKey(7, 4, { serverIds: [4] }))
})

test('cursor: pages follow each other, an all-other-mates page is skipped, a cursor that does not move ends the list', async () => {
  const pages: Record<string, ConnectionPageView> = {
    first: { connections: [view(300, 4, '2026-11-30T21:00:00', 40), view(280, 4, '2026-11-30T19:00:00', 40)], nextCursor: 'c1' },
    c1: { connections: [view(275, 9, '2026-11-29T20:00:00', 40)], nextCursor: 'c2' },
    c2: { connections: [view(273, 4, '2026-11-28T20:00:00', 40)], nextCursor: 'c3' },
    c3: { connections: [view(270, 4, '2026-11-27T20:00:00', 40)], nextCursor: 'c3' },
  }
  const asked: (string | null)[] = []
  const read = async (cursor: string | null) => { asked.push(cursor); return pages[cursor ?? 'first']! }
  const keep = connectionListRequest({ serverIds: [4] }).keep

  const first = await readConnectionPages(read, keep, null)
  assert.deepEqual(first.connections.map(value => value.connectionId), ['300', '280'])
  assert.equal(first.nextCursor, 'c1')
  // The next page has only another mate's connection: the one after it is read in the same load.
  const second = await readConnectionPages(read, keep, first.nextCursor)
  assert.deepEqual(second.connections.map(value => value.connectionId), ['273'])
  assert.equal(second.nextCursor, 'c3')
  const third = await readConnectionPages(read, keep, second.nextCursor)
  assert.deepEqual(third.connections.map(value => value.connectionId), ['270'])
  assert.equal(third.nextCursor, null)
  assert.deepEqual(asked, [null, 'c1', 'c2', 'c3'])

  // Merged: each connection once (the newer answer wins), newest first.
  const merged = mergeConnections([...first.connections, ...second.connections], [{ ...first.connections[0]!, presentSeconds: 9 }, ...third.connections])
  assert.deepEqual(merged.map(value => value.connectionId), ['300', '280', '273', '270'])
  assert.equal(merged[0]!.presentSeconds, 9)
})

test('kept pages come back in order through their cursors (coming back to the list)', () => {
  const key = connectionListKey(7, 1, { serverIds: [4] })
  const kept = new Map<string, ConnectionPageView>([
    [connectionPageKey(key, null), { connections: [view(300, 4, '2026-11-30T21:00:00', 40)], nextCursor: 'c1' }],
    [connectionPageKey(key, 'c1'), { connections: [view(280, 4, '2026-11-29T21:00:00', 40)], nextCursor: 'c2' }],
  ])
  const restored = keptConnectionPages(key, () => true, pageKey => kept.get(pageKey) ?? null)
  assert.deepEqual(restored?.connections.map(value => value.connectionId), ['300', '280'])
  assert.equal(restored?.nextCursor, 'c2')
  assert.equal(restored?.pages, 2)
  assert.equal(keptConnectionPages(connectionListKey(7, 2, { serverIds: [4] }), () => true, pageKey => kept.get(pageKey) ?? null), null)
})

// ── 내 기록: the selected day ──

const chaerin: RecordsMate = { id: 'chaerin', characterId: '4', name: '채린', serverIds: [4] }
const dohyun: RecordsMate = { id: 'dohyun', characterId: '5', name: '서도현', serverIds: [5] }
const mateOf = (id: number) => [chaerin, dohyun].find(mate => mate.serverIds.includes(id))
const dayRecord = (minutes: number) => ({ ...connectionRecord(view(1, 4, '2026-11-30T12:00:00', minutes), chaerin), id: 'day:chaerin:2026-11-30' })

test('day list: 54\'s connections replace the day records, one row per connection, newest first', () => {
  // 38: the newest two of the day (ids 300 · 290) and 「그 밖의 연결 합계」 for the rest.
  const recent38 = [connectionRecord({ ...view(300, 4, '2026-11-30T21:30:00', 40), startedAt: undefined }, chaerin), connectionRecord(view(290, 5, '2026-11-30T19:00:00', 60), dohyun)]
  const day = { key: '2026-11-30', records: [...recent38, dayRecord(110)] }
  const listed = [
    view(300, 4, '2026-11-30T21:30:00', 40), view(290, 5, '2026-11-30T19:00:00', 60), view(280, 4, '2026-11-30T16:00:00', 50),
    view(270, 4, '2026-11-30T10:00:00', 30), view(260, 4, '2026-11-30T08:00:00', 30),
  ]
  const rows = dayListRecords(day, listed, mateOf, true)
  assert.deepEqual(rows.map(record => record.id), ['300', '290', '280', '270', '260'])
  assert.equal(rows.some(isDayRecord), false)
  // The listed one keeps 54's own start (38's was only estimated).
  assert.equal(rows[0]!.startedAt, Date.parse(iso('2026-11-30T21:30:00')))
  assert.equal(rows[2]!.characterName, '채린')
})

test('day list: 38\'s view stays while 54 has nothing usable (not read, failed, empty or other mates only)', () => {
  const day = { key: '2026-11-30', records: [connectionRecord(view(300, 4, '2026-11-30T21:30:00', 40), chaerin), dayRecord(110)] }
  assert.equal(dayListRecords(day, null, mateOf, false), day.records)
  assert.equal(dayListRecords(day, [], mateOf, true), day.records)
  assert.equal(dayListRecords(day, [view(1, 99, '2026-11-30T10:00:00', 30)], mateOf, true), day.records)
  // Under a minute or another day: not a row of this day.
  assert.equal(dayListRecords(day, [view(2, 4, '2026-11-30T10:00:00', 0.5), view(3, 4, '2026-11-29T10:00:00', 30)], mateOf, true), day.records)
})

test('day list: a 38 connection not in the pages read yet stays only while more pages may hold it', () => {
  const extra = connectionRecord(view(250, 4, '2026-11-30T07:00:00', 30), chaerin)
  const day = { key: '2026-11-30', records: [extra, dayRecord(60)] }
  const listed = [view(300, 4, '2026-11-30T21:30:00', 40)]
  assert.deepEqual(dayListRecords(day, listed, mateOf, false).map(record => record.id), ['300', '250'])
  assert.deepEqual(dayListRecords(day, listed, mateOf, true).map(record => record.id), ['300'])
})

// Production bug (review 2026-12-02): selecting a board day opened its record card only when 38's newest five held one of
// its connections, so an older day (only 「이날 연결 합계」 from 38) never opened, though 54 lists that day's connections.
test('day card: a day outside 38\'s newest five opens once 54 lists its connections', () => {
  const day = { key: '2026-11-30', records: [dayRecord(110)] }
  // The old decision: 38's records of that day hold no real connection.
  assert.equal(day.records.some(record => !isDayRecord(record)), false)
  assert.equal(dayCardOutcome({ cardKey: day.key, selected: day, listLoading: true }), 'wait')
  const rows = dayListRecords(day, [view(280, 4, '2026-11-30T16:00:00', 50), view(270, 4, '2026-11-30T10:00:00', 30)], mateOf, true)
  assert.equal(dayCardOutcome({ cardKey: day.key, selected: { key: day.key, records: rows }, listLoading: false }), 'show')
  // 54 failed or listed none (38's day record stays): nothing to open.
  assert.equal(dayCardOutcome({ cardKey: day.key, selected: day, listLoading: false }), 'drop')
  // 38's newest five hold one: open at once, as before.
  const recent = { key: day.key, records: [connectionRecord(view(300, 4, '2026-11-30T21:30:00', 40), chaerin), dayRecord(110)] }
  assert.equal(dayCardOutcome({ cardKey: day.key, selected: recent, listLoading: true }), 'show')
  // Another day selected now, or none.
  assert.equal(dayCardOutcome({ cardKey: '2026-11-29', selected: recent, listLoading: true }), 'drop')
  assert.equal(dayCardOutcome({ cardKey: day.key, selected: null, listLoading: true }), 'drop')
})

// ── 내 메이트: 「전체 보기」 ──

test('mate list: 37\'s five and 54\'s pages as one list, each connection once, the next page adds below', () => {
  const recent37 = capsulesFromConnections([
    { connectionId: '300', endedAt: Date.parse(iso('2026-11-30T22:10:00')), connectedSeconds: 2400, presentSeconds: 0 },
    { connectionId: '290', endedAt: Date.parse(iso('2026-11-30T20:00:00')), connectedSeconds: 3600, presentSeconds: 0 },
  ])
  // Before 54 answers: the scene's connections, newest first.
  assert.deepEqual(listCapsules(recent37, []).map(capsule => capsule.id), ['300', '290'])
  const page1 = [view(300, 4, '2026-11-30T21:30:00', 40), view(290, 4, '2026-11-30T19:00:00', 60), view(280, 4, '2026-11-29T19:00:00', 30)]
  const rows1 = listCapsules(recent37, page1)
  assert.deepEqual(rows1.map(capsule => capsule.id), ['300', '290', '280'])
  assert.equal(rows1[0]!.startedAt, Date.parse(iso('2026-11-30T21:30:00')))
  const page2 = [view(270, 4, '2026-11-28T19:00:00', 30), view(260, 4, '2026-11-27T19:00:00', 0.5)]
  const rows2 = listCapsules(recent37, mergeConnections(page1, page2))
  // Under a minute leaves no capsule.
  assert.deepEqual(rows2.map(capsule => capsule.id), ['300', '290', '280', '270'])
  assert.deepEqual(rows2.slice(0, rows1.length), rows1)
})

// ── Local mock ──

test('local 54: a minute or more, newest start first, by mate and day, page by page with a cursor', async () => {
  const server = await createServer({ configFile: false, envDir: false, logLevel: 'silent',
    server: { middlewareMode: true, hmr: false, watch: null }, resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } } })
  try {
    const { createLocalTransport } = await server.ssrLoadModule('/src/features/local-demo/transport.ts') as typeof import('../src/features/local-demo/transport.ts')
    const store = new LocalBetaStore(null)
    store.setRecordPattern('busyDay')
    const fetch = createLocalTransport(store, async () => new Response('asset'), 'http://local.test')
    const get = async (query: string) => {
      const response = await fetch(`http://local.test/api/backend/connections${query}`)
      return { status: response.status, body: await response.json() as { data: ConnectionListResponse } }
    }
    const yesterday = businessDay(Date.now() - 86_400_000)
    const day = await get(`?date=${yesterday}`)
    assert.equal(day.status, 200)
    const listed = connectionPage(day.body.data)
    assert.equal(listed.connections.length, 7)
    assert.equal(listed.nextCursor, null)
    assert.ok(listed.connections.every((value, index, all) => index === 0 || all[index - 1]!.startedAt! >= value.startedAt!))
    assert.ok(listed.connections.every(value => businessDay(value.startedAt!) === yesterday))

    // One mate, three at a time: the pages walk the whole list once.
    const ids: string[] = []
    let cursor: string | null = null
    let pages = 0
    do {
      const { body } = await get(`?mateId=${LOCAL_CHARACTER_ID}&size=3${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)
      const page = connectionPage(body.data)
      assert.ok(page.connections.length <= 3)
      assert.ok(page.connections.every(value => value.mateId === LOCAL_CHARACTER_ID))
      ids.push(...page.connections.map(value => value.connectionId))
      cursor = page.nextCursor
      pages++
    } while (cursor && pages < 50)
    const expected = store.data.records.filter(record => record.characterIds[0] === String(LOCAL_CHARACTER_ID) && record.studySeconds >= 60 && record.endedAt <= Date.now())
    assert.equal(ids.length, expected.length)
    assert.equal(new Set(ids).size, ids.length)
    assert.ok(pages > 1)

    // Under a minute is never listed (the shortOnly pattern's days).
    store.setRecordPattern('shortOnly')
    const short = connectionPage((await get('?size=50')).body.data)
    assert.ok(short.connections.every(value => value.connectedSeconds >= 60))
    assert.equal((await get(`?date=${businessDay(Date.now() - 3 * 86_400_000)}`)).body.data.connections?.length, 0)

    for (const bad of ['?size=0', '?size=51', '?date=2026-1-1', '?cursor=oops', '?mateId=x']) assert.equal((await get(bad)).status, 400)
  } finally {
    await server.close()
  }
})
