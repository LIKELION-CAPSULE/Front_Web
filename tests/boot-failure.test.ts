import assert from 'node:assert/strict'
import test from 'node:test'
import { bootApp, showBootFailure } from '../src/app/boot-failure.ts'
import { CHUNK_RELOAD_GUARD_MS, CHUNK_RELOAD_KEY, installChunkRecovery, markChunkReload, resetChunkRecovery } from '../src/app/chunk-recovery.ts'

type Fake = { tag: string; text: string; type?: string; attributes: Record<string, string>; style: Record<string, string>; children: Fake[]; click?: () => void }
function fakeDocument() {
  const make = (tag: string): Fake => ({ tag, text: '', attributes: {}, style: {}, children: [] })
  const element = (fake: Fake) => ({
    style: fake.style,
    set textContent(value: string) { fake.text = value },
    set type(value: string) { fake.type = value },
    setAttribute: (name: string, value: string) => { fake.attributes[name] = value },
    addEventListener: (_type: string, listener: () => void) => { fake.click = listener },
    append: (...items: { fake: Fake }[]) => { fake.children.push(...items.map(item => item.fake)) },
    replaceChildren: (...items: { fake: Fake }[]) => { fake.children = items.map(item => item.fake) },
    fake,
  })
  return { doc: { createElement: (tag: string) => element(make(tag)) } as unknown as Document, root: element(make('div')) }
}

type Session = { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void; removeItem: (key: string) => void }
const memory = (): Session => {
  const map = new Map<string, string>()
  return { getItem: key => map.get(key) ?? null, setItem: (key, value) => { map.set(key, value) }, removeItem: key => { map.delete(key) } }
}

/**
 * The production entry as built: chunk-recovery installed on a page at `pathname`, then `bootApp` with an import that
 * fails the way Vite's preload helper does — it fires `vite:preloadError` and rethrows unless a listener prevented it
 * (then it resolves undefined while the page reloads).
 */
async function boot(pathname: string, storage: () => Session | null, now = 100_000) {
  resetChunkRecovery()
  const listeners: ((event: Event) => void)[] = []
  let reloads = 0
  installChunkRecovery({ addEventListener: (_type: string, listener: (event: Event) => void) => { listeners.push(listener) }, location: { pathname } } as never,
    { reload: () => { reloads++ }, now: () => now, storage })
  const load = async () => {
    const error = new TypeError('Failed to fetch dynamically imported module: /assets/bootstrap-old.js')
    const event = new Event('vite:preloadError', { cancelable: true })
    listeners.forEach(listener => listener(event))
    if (!event.defaultPrevented) throw error
    return undefined
  }
  const failed: HTMLElement[] = []
  const root = {} as HTMLElement
  await bootApp(root, load, value => { failed.push(value) })
  resetChunkRecovery()
  return { reloads, failure: failed.length === 1 && failed[0] === root, drawn: failed.length }
}

test('boot: the first chunk failing where chunk-recovery may reload → one reload, nothing drawn over it', async () => {
  const session = memory()
  assert.deepEqual(await boot('/mates/me', () => session), { reloads: 1, failure: false, drawn: 0 })
  assert.equal(session.getItem(CHUNK_RELOAD_KEY), '100000')
})

test('boot: within the reload guard (reloaded a moment ago) → the failure line, no second reload', async () => {
  const session = memory()
  markChunkReload(session, 100_000 - CHUNK_RELOAD_GUARD_MS / 2)
  assert.deepEqual(await boot('/mates/me', () => session), { reloads: 0, failure: true, drawn: 1 })
})

test('boot: entering a call screen directly (/connect/*, /tour/call/*) → the failure line at once (the reload waits for a screen change that never comes)', async () => {
  assert.deepEqual(await boot('/connect/chaerin', () => memory()), { reloads: 0, failure: true, drawn: 1 })
  assert.deepEqual(await boot('/tour/call/chaerin', () => memory()), { reloads: 0, failure: true, drawn: 1 })
})

test('boot: no sessionStorage (null, or reading it throws) → the failure line, never a reload', async () => {
  assert.deepEqual(await boot('/mates/me', () => null), { reloads: 0, failure: true, drawn: 1 })
  const blocked: Session = { getItem: () => { throw new Error('SecurityError') }, setItem: () => { throw new Error('SecurityError') }, removeItem: () => {} }
  assert.deepEqual(await boot('/mates/me', () => blocked), { reloads: 0, failure: true, drawn: 1 })
})

test('boot: a working first chunk mounts the app and draws nothing else', async () => {
  const mounted: HTMLElement[] = []
  let failed = 0
  const root = {} as HTMLElement
  await bootApp(root, () => Promise.resolve({ mountApp: value => { mounted.push(value) } }), () => { failed++ })
  assert.deepEqual([mounted.length, mounted[0] === root, failed], [1, true, 0])
})

test('boot failure line: 「문제가 생겼어요」 and one 새로고침 button that reloads on click, in the app colors', () => {
  const { doc, root } = fakeDocument()
  let reloads = 0
  showBootFailure(root as unknown as HTMLElement, doc, () => { reloads++ })
  const [screen] = root.fake.children
  assert.equal(screen?.tag, 'main')
  assert.equal(screen?.attributes.role, 'alert')
  assert.match(screen!.style.background!, /--color-canvas/)
  const [message, button] = screen!.children
  assert.match(message!.text, /문제가 생겼어요/)
  assert.equal(button?.tag, 'button')
  assert.equal(button?.type, 'button')
  assert.equal(button?.text, '새로고침')
  assert.equal(reloads, 0)
  button!.click!()
  assert.equal(reloads, 1)
})
