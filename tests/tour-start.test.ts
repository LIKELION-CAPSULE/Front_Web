import test from 'node:test'
import assert from 'node:assert/strict'

// The service tour starting by itself after a signup (user decision 2026-11-30): tour-start.ts.

class MemoryStorage {
  private values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, String(value)) }
  removeItem(key: string) { this.values.delete(key) }
  clear() { this.values.clear() }
}
const session = new MemoryStorage()
const local = new MemoryStorage()
Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: session })
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: local })

const { TOUR_START_HREF, afterSignup, beginTour, hasSeenTour, markTourSeen, takeTourNext, takeTourOrigin, tourSeenKey } = await import('../src/features/tour/tour-start.ts')

test('a new account’s first signup goes to the tour, then to where it was headed', () => {
  session.clear(); local.clear()
  assert.equal(afterSignup('/', 7), TOUR_START_HREF)
  // Stopped: back to where the signup was headed.
  assert.equal(takeTourOrigin(), '/')
  assert.equal(afterSignup('/credits/invite?code=AB12', 7), TOUR_START_HREF)
  // Finished (「메이트 만나러 가기」): the link someone sent.
  assert.equal(takeTourNext(), '/credits/invite?code=AB12')
  assert.equal(takeTourNext(), null, 'used up')
})

test('once seen (finished or stopped) it does not start by itself again; per account', () => {
  session.clear(); local.clear()
  assert.equal(hasSeenTour(7), false)
  markTourSeen(7)
  assert.ok(local.getItem(tourSeenKey(7)))
  assert.equal(tourSeenKey(7), 'capsule-tour-seen:v1:7')
  assert.equal(afterSignup('/', 7), '/', 'seen: straight to the destination')
  assert.equal(afterSignup('/', 8), TOUR_START_HREF, 'another account has not seen it')
  assert.equal(afterSignup('/', undefined), '/', 'no account id: no tour')
})

test('the footer’s 「사용법 보기」 keeps its own way: 그만보기 returns where it was opened, its end goes to home’s mates', () => {
  session.clear(); local.clear()
  afterSignup('/mates/dohyun', 9)
  // Opened from the footer afterwards: no signup destination is carried over.
  assert.equal(beginTour('/records?tour=x&account=profile'), TOUR_START_HREF)
  assert.equal(takeTourNext(), null)
  beginTour('/records?tour=x&account=profile')
  assert.equal(takeTourOrigin(), '/records')
})

test('a stored origin or next that is not an app path returns home', () => {
  for (const value of ['https://evil.example/x', '//evil.example', '/\\evil.example', '/%2e%2e//evil.example', 'javascript:alert(1)', '/x\n']) {
    session.clear()
    session.setItem('capsule-tour-origin', value)
    assert.equal(takeTourOrigin(), '/', value)
    session.setItem('capsule-tour-next', value)
    assert.equal(takeTourNext(), null, value)
  }
  session.clear()
  session.setItem('capsule-tour-next', '/mates/3?tour=x&account=profile#top')
  assert.equal(takeTourNext(), '/mates/3#top')
})
