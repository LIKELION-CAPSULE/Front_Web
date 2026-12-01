import type { MateWorldContent } from './mate-worlds.ts'

/**
 * Preloading of the world pictures (내 메이트 친밀도 로드맵 cards): a picture is fetched and decoded before a card
 * shows it, so switching mates never shows an empty card that fills in later (2026-12-01 feedback). The set of decoded
 * pictures is kept for the page session; the browser's own cache keeps the bytes.
 */
const ready = new Set<string>()
const running = new Map<string, Promise<boolean>>()

/** The picture is decoded and can be painted at once. */
export function worldImageReady(url: string | null | undefined): boolean {
  return Boolean(url) && ready.has(url!)
}

/** Fetches and decodes `url` once; resolves true when it can be shown, false when it failed (never rejects). */
export function preloadWorldImage(url: string): Promise<boolean> {
  if (ready.has(url)) return Promise.resolve(true)
  const pending = running.get(url)
  if (pending) return pending
  const load = new Promise<boolean>((resolve) => {
    if (typeof Image === 'undefined') return resolve(false)
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => {
      // `decode()` finishes the work the first paint would otherwise do; a failure there is not a failed picture.
      const done = () => resolve(true)
      if (typeof image.decode === 'function') image.decode().then(done, done)
      else done()
    }
    image.onerror = () => resolve(false)
    image.src = url
  }).then((ok) => {
    if (ok) ready.add(url)
    running.delete(url)
    return ok
  })
  running.set(url, load)
  return load
}

/** The pictures a card row of these worlds shows (the landscape backgrounds), each once. */
export function worldImageUrls(content: readonly MateWorldContent[] | null | undefined): string[] {
  const urls = new Set<string>()
  for (const item of content ?? []) if (item.backgroundUrl) urls.add(item.backgroundUrl)
  return [...urls]
}

/** Preloads every picture of these worlds (the others' while the page shows one mate). */
export function preloadWorlds(content: readonly MateWorldContent[] | null | undefined): void {
  for (const url of worldImageUrls(content)) void preloadWorldImage(url)
}

/**
 * The pictures a world's window (MateWorldDialog) shows together: its background and the mate standing in it (the
 * outfit still, or the mate's own full still). Each once, in that order; none when the world has no picture.
 */
export function worldSceneUrls(
  world: { backgroundUrl?: string; outfitPreviewUrl?: string },
  mateStill?: string,
): string[] {
  const urls = new Set<string>()
  if (world.backgroundUrl) urls.add(world.backgroundUrl)
  const mate = world.outfitPreviewUrl || mateStill
  if (mate) urls.add(mate)
  return [...urls]
}

/**
 * Fetches and decodes all of the scene's pictures; resolves once every one has settled (a failed one counts: the
 * window shows what it has rather than waiting forever). Never rejects.
 */
export function preloadWorldScene(urls: readonly string[]): Promise<void> {
  return Promise.all(urls.map(preloadWorldImage)).then(() => undefined)
}
