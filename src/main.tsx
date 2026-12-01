// Keep global CSS first in development; index.html also pins layer order before production CSS chunks.
import '@/styles/index.css'
import { captureReferralFromLocation, REFERRAL_MEMORY_ONLY } from '@/features/auth/referral-code'
import { reviewIdFromWindowName } from '@/shared/lib/review-window-name'
import { installChunkRecovery } from '@/app/chunk-recovery'
import { installAppZoomGuard } from '@/shared/lib/app-zoom'
import { bootApp } from '@/app/boot-failure'
import { devEntry, storesReferralForReal, type DevEntry } from '@/app/dev-entry'
import { rememberVideoPipOptions } from '@/features/mates/video-pip'

// CSS is loaded; verify zoom coordinates before any app UI is mounted.
installAppZoomGuard()

const root = document.getElementById('root')

if (!root) throw new Error('CAPSULE root element was not found.')

// Which app the development server mounts; decided first, so the invite code below knows where it may be stored.
// Only inside the workbench's iframe: a top-level tab drops a name left by an earlier review address.
const reviewWindowId = import.meta.env.DEV ? reviewIdFromWindowName() : null
const entry: DevEntry | 'production' = import.meta.env.DEV
  ? devEntry({ pathname: location.pathname, search: location.search, reviewWindowId, dataSource: import.meta.env.VITE_DATA_SOURCE })
  : 'production'

// Capture ?ref=<code> synchronously before React renders so forms auto-fill on direct entry. The UI review and the local
// mock keep it in memory only (their own scoped storage), never in the browser's real localStorage (referral-code.ts).
captureReferralFromLocation(undefined, undefined, storesReferralForReal(entry) ? undefined : REFERRAL_MEMORY_ONLY)

// Safari 미니 모드 스파이크 (docs/SAFARI_MINI_MODE_SPIKE.md): `?safariPip=1` is kept for this tab before the router drops
// the query. Dev / mock builds only (a production build drops this branch).
if (import.meta.env.DEV || import.meta.env.VITE_DATA_SOURCE === 'mock') rememberVideoPipOptions(location.search)

// Review code and fixtures are excluded from production, including direct review URLs (the DEV branch is dropped there).
if (import.meta.env.DEV) {
  if (entry === 'review') {
    void import('@/features/review/bootstrap').then(module => module.mountReview(root, new URLSearchParams(location.search).get('__review') || reviewWindowId))
  } else if (entry === 'local-demo') {
    void import('@/features/local-demo/bootstrap').then(module => module.mountLocalDemo(root))
  } else {
    void Promise.all([import('@/app/bootstrap'), import('@/features/review/ReviewLauncher')])
      .then(([app, review]) => app.mountApp(root, <review.ReviewLauncher />))
  }
} else {
  // A tab opened before a deploy asks for chunks that are gone: reload once for the new build (chunk-recovery.ts).
  installChunkRecovery()
  // A first chunk that still cannot load shows 「문제가 생겼어요」 + 「새로고침」 instead of a blank page (boot-failure.ts).
  void bootApp(root, () => import('@/app/bootstrap'))
}
