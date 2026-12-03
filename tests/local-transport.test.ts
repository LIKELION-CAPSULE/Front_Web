import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { LocalBetaStore, LOCAL_CHARACTER_ID, LOCAL_DOHYUN_CHARACTER_ID } from '../src/features/local-demo/store.ts'

test('local transport covers the real client boundary and never forwards API or external requests', async () => {
  const server = await createServer({ configFile: false, envDir: false, logLevel: 'silent',
    server: { middlewareMode: true, hmr: false, watch: null }, resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } } })
  try {
    const { createLocalTransport } = await server.ssrLoadModule('/src/features/local-demo/transport.ts') as typeof import('../src/features/local-demo/transport.ts')
    const store = new LocalBetaStore(null), forwarded: string[] = []
    const fetch = createLocalTransport(store, async input => { forwarded.push(String(input)); return new Response('asset') }, 'http://local.test')
    const request = (path: string, body?: object) => fetch(`http://local.test/api/backend${path}`, { method: body ? 'POST' : 'GET', ...(body ? { body: JSON.stringify(body) } : {}) })
    const home = await (await request('/home')).json()
    assert.equal(home.success, true)
    // 11-25 /home: two mate cards (채린 and the server name 서진), no rooms.
    assert.equal(home.data.rooms, undefined)
    assert.deepEqual(home.data.mates.map((mate: { id: number; name: string }) => [mate.id, mate.name]), [[LOCAL_CHARACTER_ID, '채린'], [LOCAL_DOHYUN_CHARACTER_ID, '서진']])
    assert.equal(typeof home.data.todayConnectedSeconds, 'number')
    for (const old of ['/rooms/990201', '/sessions']) assert.equal((await request(old, old === '/sessions' ? { mateId: LOCAL_CHARACTER_ID } : undefined)).status, 404)
    assert.equal((await request('/connections', { mateId: 1 })).status, 404)
    const start = await request('/connections', { mateId: LOCAL_CHARACTER_ID })
    assert.equal(start.status, 201)
    const { data } = await start.json(), path = `/connections/${data.connectionId}`
    assert.equal(data.mate.id, LOCAL_CHARACTER_ID)
    assert.equal(data.mate.format, 'ALIVING2D_V2')
    assert.equal(data.mate.modelJsonUrl, '/__local-assets/chaerin-v3/model/model.json')
    assert.equal(data.mate.engineUrl, '/__local-assets/chaerin-v3/engine/engine.js')
    assert.equal(data.greeting.trigger, 'GREETING')
    assert.equal(data.settings.talkFrequency, 'SOMETIMES')
    // 2026-11-29: the scene the server picked (the sample account is at stage 3 → EP03), its background among the
    // mate's and the outfit (a planning code the local model lacks → the model's default).
    assert.equal(data.episode, 'EP03')
    assert.equal(data.background, 'CHAERIN_EP03')
    assert.equal(data.backgrounds.length, 5)
    assert.match(data.backgrounds.find((value: { code: string }) => value.code === data.background).imageUrl, /worlds\/chaerin\/ep03-landscape\.webp/)
    assert.deepEqual([data.outfit.code, data.outfit.name], ['CHAERIN_EP03_OUTFIT', '연회색 후드티, 연청 데님'])
    const list = await (await request(`/mates/${LOCAL_CHARACTER_ID}/episodes`)).json()
    // `selectable` (requested 2026-12-03): true once a scene is open (51 takes any open scene).
    assert.deepEqual([list.data.current, list.data.stage, list.data.selectable], ['EP03', 3, true])
    assert.deepEqual(list.data.episodes.map((item: { code: string; unlocked: boolean }) => [item.code, item.unlocked]),
      [['EP01', true], ['EP02', true], ['EP03', true], ['EP04', false], ['EP05', false]])
    assert.equal(list.data.episodes[0].place, '교실')
    assert.equal(list.data.episodes[0].sampleLine, '창밖 좀 봐. …노을 지네. 뭐, 그렇다고.')
    assert.equal(typeof list.data.episodes[0].unlockedAt, 'string')
    assert.equal(list.data.episodes[3].unlockedAt, null)
    const busy = await (await request('/connections', { mateId: LOCAL_DOHYUN_CHARACTER_ID })).json()
    assert.deepEqual([busy.code, busy.detail.connectionId], ['CONNECTION_ALREADY_IN_PROGRESS', data.connectionId])
    // Retired event types are refused like the server (400 INVALID_EVENT); PRESENT has no reaction.
    for (const type of ['FOCUS', 'BREAK', 'YAWN']) assert.equal((await request(`${path}/events`, { type, occurredAt: new Date().toISOString() })).status, 400)
    const present = await (await request(`${path}/events`, { type: 'PRESENT', occurredAt: new Date().toISOString() })).json()
    assert.equal(present.data.reaction, null)
    const event = await (await request(`${path}/events`, { type: 'RETURN', occurredAt: new Date().toISOString() })).json()
    // Faces come as the v2 Korean label (a string in 18), like the backend seed (live2d_expressions.name)
    assert.deepEqual([event.data.reaction.trigger, event.data.reaction.expression], ['RETURN', '웃음'])
    const reaction = await (await request(`${path}/events/${event.data.eventId}/reaction`, { requestId: 'event-request', tts: false })).json()
    assert.equal(reaction.data.requestId, 'event-request')
    assert.equal(reaction.data.characters[0].expression.name, '웃음')
    assert.ok(reaction.data.characters[0].content)
    const idle = await (await request(`${path}/events`, { type: 'IDLE_TALK', occurredAt: new Date().toISOString() })).json()
    assert.equal(idle.data.reaction.trigger, 'IDLE')
    // A message for a mate who is not in this connection is refused.
    assert.equal((await request(`${path}/messages`, { requestId: 'wrong-mate', characterId: LOCAL_DOHYUN_CHARACTER_ID, content: '안녕', inputType: 'TEXT', tts: false })).status, 400)
    const stream = await request(`${path}/messages/stream`, { requestId: 'message-request', characterId: LOCAL_CHARACTER_ID, content: '안녕', inputType: 'TEXT', mode: 'BASIC', tts: false })
    assert.match(stream.headers.get('content-type')!, /text\/event-stream/)
    const wire = await stream.text()
    assert.match(wire, /event: reply/)
    const done = JSON.parse(wire.split('event: done\ndata: ')[1]!.trim())
    assert.equal(done.requestId, 'message-request')
    assert.deepEqual(done.expression, { name: '웃음' })
    // 2026-12-01 `lines`: the reply sentence by sentence, each on its own face (the first is the reply's face).
    assert.equal(done.lines.map((value: { content: string }) => value.content).join(' '), done.content)
    assert.deepEqual(done.lines.map((value: { emotion: string | null }) => value.emotion), ['웃음', '수줍음', '삐짐'])
    assert.deepEqual(done.lines[1].expression, { name: '수줍음', file: null })
    assert.deepEqual([done.mode, done.charged, typeof done.credits.todayRemaining], ['BASIC', 0, 'number'])
    assert.equal(done.success, undefined)
    const beat = await request(`${path}/heartbeat`, { connectedSeconds: 0, presentSeconds: 0, cameraOnSeconds: 0, pipSeconds: 0 })
    assert.equal(beat.status, 200)
    assert.equal((await beat.json()).data.minorRemainingSeconds, null)
    // 0 ≤ present ≤ cameraOn ≤ connected ≤ elapsed, pip ≤ connected; the old body is refused.
    for (const body of [{ studySeconds: 0, presentSeconds: 0 }, { connectedSeconds: 0, presentSeconds: 1, cameraOnSeconds: 0, pipSeconds: 0 }, { connectedSeconds: 3600, presentSeconds: 0, cameraOnSeconds: 0, pipSeconds: 0 }]) {
      const refused = await (await request(`${path}/heartbeat`, body)).json()
      assert.equal(refused.code, 'INVALID_CONNECTION_TIME')
    }
    assert.equal((await request(path)).status, 409, '23 while running: CONNECTION_IN_PROGRESS')
    const resume = await (await request(`${path}/resume`, {})).json()
    assert.deepEqual([resume.data.connectionId, resume.data.connectedSeconds], [data.connectionId, 0])
    // 17 continues in the same scene.
    assert.deepEqual([resume.data.episode, resume.data.background, resume.data.outfit?.code], ['EP03', 'CHAERIN_EP03', 'CHAERIN_EP03_OUTFIT'])
    const report = await (await request(`${path}/end`, { connectedSeconds: 0, presentSeconds: 0, cameraOnSeconds: 0, pipSeconds: 0, endType: 'NORMAL' })).json()
    assert.equal(report.data.connectionId, data.connectionId)
    assert.equal(report.data.mate.id, LOCAL_CHARACTER_ID)
    assert.equal(report.data.relation.stageProgress, 85)
    assert.equal((await request(path)).status, 200)
    assert.equal((await request(`${path}/resume`, {})).status, 409)
    assert.equal((await request(`${path}/end`, { connectedSeconds: 0, presentSeconds: 0, cameraOnSeconds: 0, pipSeconds: 0 })).status, 200, '22 again returns the same record')

    // 서도현 (server name 서진): his own model (the seojin bundle), reactions, reply and closing line; never 채린's.
    const second = await (await request('/connections', { mateId: LOCAL_DOHYUN_CHARACTER_ID })).json()
    assert.equal(second.data.mate.name, '서진')
    assert.equal(second.data.mate.modelJsonUrl, '/__local-assets/seojin/model/model.json')
    assert.equal(second.data.mate.engineUrl, '/__local-assets/seojin/engine/engine.js')
    const secondPath = `/connections/${second.data.connectionId}`
    const away = await (await request(`${secondPath}/events`, { type: 'AWAY', occurredAt: new Date().toISOString() })).json()
    assert.equal(away.data.reaction.intensity, 1)
    const awayLine = await (await request(`${secondPath}/events/${away.data.eventId}/reaction`, { requestId: 'dohyun-away', intensity: 1, tts: false })).json()
    assert.equal(awayLine.data.characters[0].characterId, LOCAL_DOHYUN_CHARACTER_ID)
    assert.equal(awayLine.data.characters[0].content, '어디 가냐. 금방 올 거지?')
    const answer = await (await request(`${secondPath}/messages`, { requestId: 'dohyun-message', characterId: LOCAL_DOHYUN_CHARACTER_ID, content: '이거 모르겠어', inputType: 'TEXT', tts: false })).json()
    assert.equal(answer.data.content, '잠깐 봐봐. …아, 이거네. 여기부터 다시 해.')
    const secondReport = await (await request(`${secondPath}/end`, { connectedSeconds: 0, presentSeconds: 0, cameraOnSeconds: 0, pipSeconds: 0, endType: 'AUTO_AWAY' })).json()
    assert.equal(secondReport.data.mate.id, LOCAL_DOHYUN_CHARACTER_ID)
    assert.equal(secondReport.data.endType, 'AUTO_AWAY')
    assert.equal(secondReport.data.closingLine, '다 했네. 오늘 좀 열심히 했다? 수고했어.')
    assert.equal(store.data.records[0]!.characterIds[0], String(LOCAL_DOHYUN_CHARACTER_ID))
    assert.equal(store.data.records[0]!.roomId, String(LOCAL_DOHYUN_CHARACTER_ID))
    assert.equal(store.data.records[0]!.characterName, '서도현', 'display name')

    // 29 · 30 settings, 31 detail, 32 chat room, 33 · 34 credits, 35 · 36 · 39 referrals, 37 · 38 records, 48 login mates.
    const settings = await (await fetch('http://local.test/api/backend/me/settings', { method: 'PATCH', body: JSON.stringify({ voiceVolume: 30, pipSize: 'L' }) })).json()
    assert.deepEqual([settings.data.voiceVolume, settings.data.pipSize, settings.data.talkFrequency], [30, 'L', 'SOMETIMES'])
    assert.equal((await fetch('http://local.test/api/backend/me/settings', { method: 'PATCH', body: JSON.stringify({ volume: 30 }) })).status, 400)
    assert.equal((await (await fetch('http://local.test/api/backend/me/settings', { method: 'PATCH', body: JSON.stringify({ pipSize: null }) })).json()).data.pipSize, 'M')
    const detail = await (await request(`/mates/${LOCAL_CHARACTER_ID}`)).json()
    assert.deepEqual([detail.data.id, detail.data.model.format, detail.data.hasConversation], [LOCAL_CHARACTER_ID, 'ALIVING2D_V2', true])
    const room = await (await request(`/mates/${LOCAL_CHARACTER_ID}/messages?size=1`)).json()
    assert.equal(room.data.messages.length, 1)
    assert.equal(typeof room.data.nextCursor, 'string')
    const credits = await (await request('/credits')).json()
    assert.equal(typeof credits.data.todayUsed, 'number')
    const ledger = await (await request('/credits/transactions?filter=USE')).json()
    assert.ok(ledger.data.items.every((item: { type: string }) => item.type === 'USE'))
    assert.equal((await request('/credits/transactions?filter=BAD')).status, 400)
    // 34 pages: newest first, `size`, `nextCursor` → the next page, no repeats, the last page has none.
    const all = (await (await request('/credits/transactions?size=50')).json()).data.items as { id: number }[]
    const firstPage = (await (await request('/credits/transactions?size=3')).json()).data
    assert.deepEqual(firstPage.items.map((item: { id: number }) => item.id), all.slice(0, 3).map(item => item.id))
    assert.equal(firstPage.nextCursor, String(all[2]!.id))
    const secondPage = (await (await request(`/credits/transactions?size=50&cursor=${firstPage.nextCursor}`)).json()).data
    assert.deepEqual(secondPage.items.map((item: { id: number }) => item.id), all.slice(3).map(item => item.id))
    assert.equal(secondPage.nextCursor, null)
    for (const bad of ['size=0', 'size=51', 'cursor=x']) assert.equal((await request(`/credits/transactions?${bad}`)).status, 400)
    // 35: the friends who used my code (two rewarded, one not yet), newest first; 39 names my own code too.
    const mine = (await (await request('/referrals/me')).json()).data
    assert.deepEqual(mine.friends.map((friend: { status: string }) => friend.status), ['JOINED', 'QUALIFIED', 'QUALIFIED'])
    assert.equal(mine.link, 'http://local.test/i/LOCALCAPSULE')
    assert.equal((await request('/referrals/LOCALCAPSULE')).status, 200)
    assert.equal((await (await request('/referrals', { code: 'LOCALCAPSULE', deviceHash: 'a'.repeat(64) })).json()).code, 'REFERRAL_SELF')
    // The attendance API (52, the default source since 2026-11-29) answers in the deployed shape.
    const attendance = await request('/attendance')
    assert.equal(attendance.status, 200)
    assert.deepEqual(Object.keys((await attendance.json()).data).sort(), ['checkedToday', 'cycleDay', 'cycleLength', 'rewardPerDay', 'totalDays'])
    assert.equal((await request('/referrals/NOPE')).status, 404)
    assert.equal((await (await request('/referrals/friend1000')).json()).data.rewardOnFirstConnection, 1000)
    assert.equal((await request('/referrals', { code: 'FRIEND1000' })).status, 400, 'deviceHash is required')
    assert.equal((await request('/referrals', { code: 'FRIEND1000', deviceHash: 'a'.repeat(64) })).status, 201)
    assert.equal((await (await request('/referrals', { code: 'CAPSULE2026', deviceHash: 'a'.repeat(64) })).json()).code, 'REFERRAL_ALREADY_ENTERED')
    assert.equal((await (await request('/referrals/me')).json()).data.canEnterCode, false)
    const myMates = await (await request('/mates/me')).json()
    assert.equal(myMates.data.mates.length, 2)
    assert.equal((await request('/records')).status, 400, 'range is required')
    const year = await (await request('/records?range=YEAR')).json()
    assert.equal(year.data.buckets.length, 12)
    assert.ok(year.data.connectionCount >= 2)
    const loginMates = await (await request('/login-mates')).json()
    assert.equal(loginMates.data.mates[0].model.format, 'ALIVING2D_V2')
    assert.equal((await request('/unknown-beta-api')).status, 404)
    await assert.rejects(fetch('https://api.capsule.ai.kr/api/me'))
    await assert.rejects(fetch('http://local.test/upload', { method: 'POST' }))
    assert.deepEqual(forwarded, [])
    await fetch('http://local.test/__local-assets/chaerin/model.model3.json')
    assert.equal(forwarded.length, 1)
    store.reset('failure')
    assert.equal((await request('/home')).status, 503)
    assert.equal((await request('/home')).status, 200)
    store.reset('loading')
    const controller = new AbortController()
    const pending = fetch('http://local.test/api/backend/home', { signal: controller.signal })
    controller.abort()
    await assert.rejects(pending)
  } finally { await server.close() }
})

test('local transport plays the attendance API (52 · 53) as deployed', async () => {
  const server = await createServer({ configFile: false, envDir: false, logLevel: 'silent',
    server: { middlewareMode: true, hmr: false, watch: null }, resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } } })
  const session = new Map<string, string>()
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: { getItem: (key: string) => session.get(key) ?? null } })
  try {
    // The default since 2026-11-29 (no QA switch set).
    const { createLocalTransport } = await server.ssrLoadModule('/src/features/local-demo/transport.ts') as typeof import('../src/features/local-demo/transport.ts')
    const { LocalBetaStore: Store } = await server.ssrLoadModule('/src/features/local-demo/store.ts') as typeof import('../src/features/local-demo/store.ts')
    // Noon in Seoul: from 00:00 to 05:00 yesterday's attendance credit would still be in the wallet (the 05:00 rule,
    // local-demo.test.ts), so the counts below hold at any hour the tests run.
    const noon = Date.parse(`${new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(Date.now())}T12:00:00+09:00`)
    const store = new Store(null, () => noon)
    assert.equal(store.attendanceApi, true)
    const fetch = createLocalTransport(store, async () => new Response('asset'), 'http://local.test')
    const request = (path: string, body?: object) => fetch(`http://local.test/api/backend${path}`, { method: body ? 'POST' : 'GET', ...(body ? { body: JSON.stringify(body) } : {}) })
    // No grant on reads: the day's credits wait for the check-in.
    const me = (await (await request('/me')).json()).data
    assert.deepEqual([me.credits.attendanceGrantedNow, me.credits.attendanceRemaining, me.credits.todayRemaining], [false, 0, 2000])
    const status = (await (await request('/attendance')).json()).data
    assert.deepEqual(status, { checkedToday: false, cycleDay: 4, cycleLength: 14, totalDays: 4, rewardPerDay: 1500 })
    const checkIn = await request('/attendance/check-in', {})
    assert.equal(checkIn.status, 201)
    const granted = (await checkIn.json()).data
    assert.deepEqual([granted.granted, granted.cycleDay, granted.credits.todayRemaining, granted.credits.attendanceRemaining], [1500, 5, 3500, 1500])
    assert.equal((await (await request('/attendance')).json()).data.checkedToday, true)
    const again = await request('/attendance/check-in', {})
    assert.deepEqual([again.status, (await again.json()).code], [409, 'ALREADY_CHECKED_IN'])

    // Day by day to the end of the 14-day line: then 409 ATTENDANCE_COMPLETED, and nothing more is granted.
    let clock = noon
    const timed = new Store(null, () => clock)
    const timedFetch = createLocalTransport(timed, async () => new Response('asset'), 'http://local.test')
    const timedRequest = (path: string, body?: object) => timedFetch(`http://local.test/api/backend${path}`, { method: body ? 'POST' : 'GET', ...(body ? { body: JSON.stringify(body) } : {}) })
    let last = (await (await timedRequest('/attendance')).json()).data
    for (let guard = 0; last.cycleDay < 14 && guard < 30; guard++) {
      if (!last.checkedToday) assert.equal((await timedRequest('/attendance/check-in', {})).status, 201)
      clock += 86_400_000
      last = (await (await timedRequest('/attendance')).json()).data
    }
    assert.deepEqual([last.cycleDay, last.cycleLength, last.checkedToday], [14, 14, false])
    const entries = timed.data.wallet.entries.length
    const done = await timedRequest('/attendance/check-in', {})
    assert.deepEqual([done.status, (await done.json()).code], [409, 'ATTENDANCE_COMPLETED'])
    assert.equal(timed.data.wallet.entries.length, entries, 'no grant once the line is filled')

    // The app takes 409 ATTENDANCE_COMPLETED as the filled line (no error), and does not ask again once it knows.
    const service = await server.ssrLoadModule('/src/features/attendance/attendance-service.ts') as typeof import('../src/features/attendance/attendance-service.ts')
    const { ApiError } = await server.ssrLoadModule('/src/shared/api/client.ts') as typeof import('../src/shared/api/client.ts')
    let posts = 0
    const completedServer = { request: async (path: string, options?: { method?: string }) => {
      if (options?.method === 'POST') { posts++; throw new ApiError('', 409, 'ATTENDANCE_COMPLETED') }
      assert.equal(path, '/attendance')
      return { checkedToday: false, cycleDay: 14, cycleLength: 14, totalDays: 14, rewardPerDay: 1500 }
    } }
    const filled = await service.postCheckIn(completedServer as never, 1, service.attendanceFromApi({ checkedToday: false, cycleDay: 13 }))
    assert.deepEqual([filled.credit, filled.state.cycleDay, filled.state.completed, filled.state.checkedToday], [0, 14, true, false])
    const known = await service.postCheckIn(completedServer as never, 1, service.attendanceFromApi({ checkedToday: false, cycleDay: 14 }))
    assert.deepEqual([known.credit, known.state.completed], [0, true])
    assert.equal(posts, 1)
  } finally {
    if (previous) Object.defineProperty(globalThis, 'sessionStorage', previous)
    else delete (globalThis as { sessionStorage?: unknown }).sessionStorage
    await server.close()
  }
})
