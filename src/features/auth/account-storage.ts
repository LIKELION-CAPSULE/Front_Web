type SnapshotStorage = Pick<Storage, 'length' | 'key' | 'removeItem'>

function removeMatching(storage: SnapshotStorage, matches: (key: string) => boolean) {
  for (let index = storage.length - 1; index >= 0; index--) {
    const key = storage.key(index)
    if (key && matches(key)) storage.removeItem(key)
  }
}

/** Where the plain-text conversations and records are kept per account (`connection-cache.ts`, and the legacy keys). */
const CONVERSATION_PREFIXES = ['capsule-beta-cache:v1:', 'capsule-dummy:v1:', 'capsule-saved-rooms:'] as const

/**
 * Conversations and records kept on this browser in plain text: one account's (`userId`), or every account's when no
 * account is known (a session already gone on a fresh page). Removed when an account signs out or its session ends, so
 * the next person on this browser cannot read them; signing in again loads the same history from the server
 * (32 · 38 · 23). Settings and "already shown" marks stay, so signing in again plays exactly as before.
 */
export function removeSignedOutSnapshots(storage: SnapshotStorage, userId?: number) {
  if (userId) {
    const keys = new Set(CONVERSATION_PREFIXES.map(prefix => `${prefix}${userId}`))
    removeMatching(storage, key => keys.has(key))
  } else removeMatching(storage, key => CONVERSATION_PREFIXES.some(prefix => key.startsWith(prefix)))
}

/** Remove everything this account kept on this browser (withdrawal) without clearing other accounts. */
export function removeAccountSnapshots(storage: SnapshotStorage, userId: number) {
  const keys = new Set([
    `capsule-saved-rooms:${userId}`, `capsule-dummy:v1:${userId}`, `capsule-beta-cache:v1:${userId}`,
    `capsule-pip-speech:v1:${userId}`, `capsule-connection-settings:v1:${userId}`, `capsule-stt-notice:v1:${userId}`,
    `capsule-voice-intro:v1:${userId}`, `capsule-tour-seen:v1:${userId}`, `capsule-attendance-received:${userId}`,
  ])
  const prefixes = [
    `capsule-presence:${userId}:`, `capsule-session:${userId}:`, `capsule-goal-notice:${userId}:`,
    `capsule-mate-alert:v1:${userId}:`, `capsule-affinity-seen:${userId}:`, `capsule-jar-visit:v1:${userId}:`,
  ]
  removeMatching(storage, key => keys.has(key) || prefixes.some(prefix => key.startsWith(prefix)))
}

/** Per-connection leftovers of this tab's calls, keyed by connection id (no account id): the intimacy chip, the call room's background, the stroke count, the «closing voice played» mark and the outfit worn. */
const TAB_CALL_PREFIXES = ['capsule-call-intimacy:', 'capsule-call-background:', 'capsule-call-taps:', 'capsule-call-closing:', 'capsule-call-outfit:'] as const

/**
 * This tab's sign-in, signup and call leftovers that carry no account id (the onboarding draft holds the nickname):
 * removed on withdrawal, where they can only belong to the account that just left. The device id
 * (`capsule-device:v1`) is kept on purpose.
 */
export function removeTabAccountState(storage: SnapshotStorage) {
  const keys = new Set([
    'capsule-login-provider', 'capsule-kakao', 'capsule-kakao-signup', 'capsule-onboarding-draft:v1',
    'capsule-tour-origin', 'capsule-tour-next',
  ])
  removeMatching(storage, key => keys.has(key) || TAB_CALL_PREFIXES.some(prefix => key.startsWith(prefix)))
}
