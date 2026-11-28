import { Navigate } from 'react-router'

/**
 * A mate that /home does not list (/mates/:id, /connect/:id): back to 홈 with the 「페이지를 찾을 수 없어요」 notice
 * (HomePage). Unknown addresses (the `*` route) show the 404 screen instead (pages/NotFoundPage).
 */
export function NotFoundRedirect() {
  return <Navigate to="/" replace state={{ notice: 'page-not-found' }} />
}
