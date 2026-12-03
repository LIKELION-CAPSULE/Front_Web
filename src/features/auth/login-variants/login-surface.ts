import { KAKAO_TERMS_PATH } from '../kakao-signup.ts'

/**
 * Where /login shows its sign-in (2026-12-03 user decision, concept b 「세계관 장면 + 대사창」):
 * - `dialogue`: the first screen. Kakao and the email links sit in the right column of the dialogue box at the bottom.
 * - `panel`: every form (이메일 로그인, 회원가입 and its email check, 비밀번호 찾기, 출시 알림, the Kakao consent screen).
 *   They open in a panel from the right of the scene; the scene slides left so her face stays in view.
 *
 * Read from the address, so the layout knows it on the first render and the page under it is never remounted.
 */
export type LoginSurface = 'dialogue' | 'panel'

const PANEL_MODES = new Set(['login', 'signup', 'forgot-password', 'waitlist'])

export function loginSurface(pathname: string, search: string): LoginSurface {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (path === KAKAO_TERMS_PATH) return 'panel'
  const params = new URLSearchParams(search)
  if (params.has('token')) return 'panel'
  return PANEL_MODES.has(params.get('mode') ?? '') ? 'panel' : 'dialogue'
}
