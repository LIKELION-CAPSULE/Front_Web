/**
 * Which app the development server mounts (main.tsx): the UI review (`/__review`, `?__review=`, or a review preview
 * iframe's window name), the local mock (any data source but `api`), or the app against the API. Production builds
 * always mount the app.
 */
export type DevEntry = 'review' | 'local-demo' | 'api'

export function devEntry(input: { pathname: string; search: string; reviewWindowId: string | null; dataSource: string | undefined }): DevEntry {
  const query = new URLSearchParams(input.search).get('__review')
  if (input.pathname === '/__review' || query || input.reviewWindowId) return 'review'
  return input.dataSource !== 'api' ? 'local-demo' : 'api'
}

/** Whether an invite code in the address may go to the browser's real storage: not from the review or the mock. */
export function storesReferralForReal(entry: DevEntry | 'production'): boolean {
  return entry === 'api' || entry === 'production'
}
