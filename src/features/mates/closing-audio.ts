import type { AllowlistOptions } from '../mate-render/mate-source.ts'

/**
 * The closing line's pre-made voice on the connection record (backend api.md 22 · 23 `closingLineAudioUrl`, 2026-12-01):
 * the CDN mp3 `voice/closing/<mate code>/<n>.mp3` recorded for exactly that sentence; null when the sentence is not one of
 * the recorded ones. When it plays is the front end's decision (user, 2026-12-01): once, on the record the user lands on
 * straight after hanging up (the hang-up entrance), and only with 메이트 음성 on. A record opened later (최근 캡슐 · 내 기록)
 * or the same one after a reload is silent. No credits: the file is pre-made. Dependency-free (tests/closing-audio.test.ts).
 */
type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

/** Session-storage keys of «this connection's closing voice was already played (or tried) in this tab». */
export const CLOSING_AUDIO_PREFIX = 'capsule-call-closing:'
const key = (connectionId: string) => `${CLOSING_AUDIO_PREFIX}${connectionId}`

function originOf(raw: string | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null
  try {
    const url = new URL(raw.trim())
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : null
  } catch {
    return null
  }
}

/**
 * 22 · 23 `closingLineAudioUrl` → a URL the page may play, else undefined (null, missing, malformed or not allowed: the
 * record is then silent, never an error). Allowed: an mp3 on the page's own origin (the local mock's `/voice/…`), on the
 * API origin, or `https:` on the origin of a configured asset storage (`engineAllowlist().sources`: this project's Supabase
 * storage unless `VITE_ENGINE_ALLOWLIST` says otherwise). Never credentials, backslashes, encoded slashes or dots,
 * protocol-relative or `data:` URLs.
 */
export function closingAudioUrl(value: unknown, options: AllowlistOptions = {}): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!trimmed || trimmed.startsWith('//') || trimmed.includes('\\') || /%(2e|2f|5c|25)/i.test(trimmed)) return undefined
  const pageOrigin = originOf(options.pageOrigin)
  let url: URL
  try {
    url = pageOrigin ? new URL(trimmed, pageOrigin) : new URL(trimmed)
  } catch {
    return undefined
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined
  if (url.username || url.password || url.pathname.includes('//') || !url.pathname.toLowerCase().endsWith('.mp3')) return undefined
  const sameOrigin = pageOrigin !== null && url.origin === pageOrigin
  const apiOrigin = originOf(options.apiBaseUrl)
  const storage = url.protocol === 'https:' && (options.sources ?? []).some(source => source.origin === url.origin)
  const api = url.protocol === 'https:' && apiOrigin !== null && url.origin === apiOrigin
  return sameOrigin || api || storage ? url.href : undefined
}

/**
 * Plays only on the record straight after the hang-up, with 메이트 음성 on and a voice you can hear (volume above 0), and
 * when the server sent a usable file.
 */
export function shouldPlayClosingAudio(input: { fresh: boolean; url: string | undefined; voiceOn: boolean; volume: number }): boolean {
  return input.fresh && Boolean(input.url) && input.voiceOn && input.volume > 0
}

/**
 * The first look claims the one play: true once per connection in this tab (the hang-up entrance's history state survives
 * a reload, so the mark is what keeps a refreshed record silent). Storage that cannot be used claims nothing (silent), never throws.
 */
export function claimClosingAudio(connectionId: string | undefined, storage: StorageLike | undefined = sessionStorageOrUndefined()): boolean {
  if (!connectionId || !storage) return false
  try {
    if (storage.getItem(key(connectionId))) return false
    storage.setItem(key(connectionId), '1')
    return true
  } catch {
    return false
  }
}

function sessionStorageOrUndefined(): StorageLike | undefined {
  try {
    return typeof sessionStorage === 'undefined' ? undefined : sessionStorage
  } catch {
    return undefined
  }
}

/**
 * The automatic play of one mounted record screen: at most once per connection, whatever the settings do afterwards
 * (메이트 음성 off → on, volume 0 → above 0 only re-open the gate; the play button still works by hand).
 * `claim` is the tab's one claim (`claimClosingAudio`), kept here so React StrictMode's second run of the effect — which
 * `release`s first, like a screen that was left — finds it still ours and plays again instead of finding it taken.
 */
export function createClosingAutoplay(claim: (connectionId: string) => boolean = connectionId => claimClosingAudio(connectionId)) {
  let claimed: string | null = null
  let played: string | null = null
  return {
    /** True when the voice should start now: the first time for this connection since the screen came up. */
    start(connectionId: string): boolean {
      if (claimed !== connectionId) {
        if (!claim(connectionId)) return false
        claimed = connectionId
      }
      if (played === connectionId) return false
      played = connectionId
      return true
    },
    /** The screen was left (or StrictMode rehearsed leaving it): the sound is stopped, so the next `start` may play it. */
    release() { played = null },
  }
}
