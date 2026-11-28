import { useEffect } from 'react'
import { ButtonLink } from '@/shared/ui/Button'
import { NOT_FOUND_TITLE } from '@/app/page-title'
import { useBackend } from '@/features/backend/backend-context'
import { useDemo } from '@/features/demo/demo-context'
import NotFoundScene from '@/features/not-found/NotFoundScene'
import { notFoundSceneCanAnimate } from '@/features/not-found/realtime'
import still1x from '@/assets/not-found/broken-capsule.webp'
import still2x from '@/assets/not-found/broken-capsule@2x.webp'
import '@/features/not-found/not-found-page.css'

const LANDING_URL = 'https://landing.capsule.ai.kr'
/** The scene's still image (the frame the 3D starts from): before the 3D, and instead of it when it cannot run. */
const STILL = { src: still1x, srcSet: `${still1x} 1760w, ${still2x} 3520w` }

/**
 * Any address the app does not have (the `*` route, signed in or not), and a mate or connection record this account
 * does not have (MateDetailPage, ConnectionPage, ConnectionRecordPage; signed out, those still go to the login): the
 * same screen as the landing's 404, without the site header or footer. Signed in, one way back (홈으로); signed out, 로그인 and 서비스 소개. Until the session is known the
 * buttons' row keeps its height and stays empty, so nothing jumps or offers the wrong way.
 * The page is not indexed: vercel.json sends `X-Robots-Tag: noindex` for every path but the public ones.
 */
export default function NotFoundPage() {
  const backend = useBackend()
  const { state } = useDemo()
  const known = backend.status !== 'loading'
  // A missing mate or record keeps its address, whose own title (「메이트」 · 「연결 기록」) would be wrong here.
  useEffect(() => { document.title = NOT_FOUND_TITLE }, [])
  return (
    <main id="main-content" tabIndex={-1} className="not-found-page focus:outline-none">
      <NotFoundScene canAnimate={notFoundSceneCanAnimate} still={STILL} />
      <div className="not-found-page__copy">
        <p className="sr-only">404 오류</p>
        <h1 className="type-page-title text-ink">이 페이지를 찾을 수 없어요</h1>
        <p className="type-body text-muted">주소가 바뀌었거나 사라진 페이지예요. 주소를 다시 확인하거나 홈에서 시작해 주세요.</p>
        <div className="not-found-page__actions" aria-busy={!known || undefined}>
          {known && (state.profile.loggedIn
            ? <ButtonLink to="/" replace>홈으로</ButtonLink>
            : <>
              <ButtonLink to="/login">로그인</ButtonLink>
              <ButtonLink to={LANDING_URL} variant="secondary">서비스 소개</ButtonLink>
            </>)}
        </div>
      </div>
    </main>
  )
}
