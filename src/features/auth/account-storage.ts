type SnapshotStorage = Pick<Storage, 'length' | 'key' | 'removeItem'>

function removeMatching(storage: SnapshotStorage, matches: (key: string) => boolean) {
  for (let index = storage.length - 1; index >= 0; index--) {
    const key = storage.key(index)
    if (key && matches(key)) storage.removeItem(key)
  }
}

/**
 * The account's conversations and records kept on this browser in plain text (`connection-cache.ts`, and the legacy
 * keys it still migrates from). Removed when the account signs out or its session ends, so the next person on this
 * browser cannot read them; signing in again loads the same history from the server (32 · 38 · 23). Settings and
 * "already shown" marks stay, so signing in again plays exactly as before.
 */
export function removeSignedOutSnapshots(storage: SnapshotStorage, userId: number) {
  const keys = new Set([`capsule-beta-cache:v1:${userId}`, `capsule-dummy:v1:${userId}`, `capsule-saved-rooms:${userId}`])
  removeMatching(storage, key => keys.has(key))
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
  removeMatching(storage, key => keys.has(key) || key.startsWith('capsule-call-intimacy:'))
}
