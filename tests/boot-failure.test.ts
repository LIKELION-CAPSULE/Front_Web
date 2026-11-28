import assert from 'node:assert/strict'
import test from 'node:test'
import { bootApp, showBootFailure } from '../src/app/boot-failure.ts'
import { installChunkRecovery, markChunkReload, resetChunkRecovery } from '../src/app/chunk-recovery.ts'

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

const failingImport = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module: /assets/bootstrap-old.js'))

test('boot: the first chunk failing inside the reload guard (or on /connect/*) leaves the failure line, not a blank root', async () => {
  // The sequence of review item 4: chunk-recovery declines to reload (reloaded a moment ago), so the import rejects.
  resetChunkRecovery()
  const listeners: ((event: Event) => void)[] = []
  const storage = new Map<string, string>()
  const session = { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value) }, removeItem: () => {} }
  let reloads = 0
  installChunkRecovery({ addEventListener: (_type: string, listener: (event: Event) => void) => { listeners.push(listener) }, location: { pathname: '/mates/me' } } as never,
    { reload: () => { reloads++ }, now: () => 10_000, storage: () => session })
  markChunkReload(session, 5_000)
  const event = new Event('vite:preloadError', { cancelable: true })
  listeners.forEach(listener => listener(event))
  assert.equal(event.defaultPrevented, false)
  assert.equal(reloads, 0)

  const failed: unknown[] = []
  const mounted: unknown[] = []
  const root = {} as HTMLElement
  await bootApp(root, failingImport, value => { failed.push(value) })
  assert.deepEqual(failed, [root])
  // Only the user's click reloads (no automatic reload beside chunk-recovery's).
  assert.equal(reloads, 0)
  await bootApp(root, () => Promise.resolve({ mountApp: value => { mounted.push(value) } }), value => { failed.push(value) })
  assert.deepEqual(mounted, [root])
  assert.equal(failed.length, 1)
  resetChunkRecovery()
})

test('boot: when chunk-recovery is already reloading (the import resolves empty), nothing is mounted or drawn', async () => {
  let failed = 0
  await bootApp({} as HTMLElement, () => Promise.resolve(undefined), () => { failed++ })
  assert.equal(failed, 0)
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
