import { withParticle } from '../shared/lib/korean.ts'

/** The browser tab title for each route: 「캡슐 CAPSULE · 화면」. Pages with their own steps (로그인 · 온보딩 · 비밀번호) refine it. */
const titles: Record<string, string> = {
  '/': '홈',
  '/records': '내 기록',
  '/characters': '내 메이트',
  '/mates/me': '내 메이트',
  '/credits': '내 크레딧',
  '/credits/invite': '친구 초대',
  '/credits/charge': '친구 초대',
  // The invite link's landing (/i/<code> → /invite) shows the same page.
  '/invite': '친구 초대',
  // Opens 홈's account settings at once (AccountRedirect).
  '/mypage': '계정 설정',
  // The same as index.html's <title> (the OG block), so the first screen keeps one title from first paint on.
  '/login': '나만의 AI 메이트',
  // OnboardingPage's own first-step title, so the tab does not change once it shows.
  '/onboarding': '프로필 만들기',
  '/password/reset': '비밀번호 재설정',
  '/reset-password': '비밀번호 재설정',
  '/oauth/kakao': '카카오 로그인',
  '/login/kakao-terms': '약관 동의',
  // Development only (App.tsx registers it behind import.meta.env.DEV): the login screen concepts. A production build
  // (DEV false) drops the entry; plain Node (the unit tests, no Vite env) keeps it so the route check sees a title.
  ...(import.meta.env?.DEV !== false ? { '/dev/login-concepts': '로그인 시안' } : {}),
}

/** The 404 screen's title: unknown addresses here, and the pages that show the 404 screen set it themselves (NotFoundPage). */
export const NOT_FOUND_TITLE = '캡슐 CAPSULE · 페이지를 찾을 수 없어요'

/**
 * The mate id of a page titled by the mate's name: 메이트 상세 (/mates/:id), 연결 (/connect/:id) and the service tour's
 * practice call (/tour/call/:id, the same call screen).
 */
export function titledMateId(pathname: string) {
  const match = /^\/(mates|connect|tour\/call)\/([^/]+)\/?$/.exec(pathname)
  return match && !titles[pathname] ? match[2] : undefined
}

/**
 * 메이트 상세 is 「캡슐 CAPSULE · 채린」 and the call 「캡슐 CAPSULE · 채린과 연결 중」 once the mate is known (/home); until then
 * 「메이트」 and 「연결」. After hanging up, the record page (/connections/:id) has its own title.
 */
export function pageTitle(pathname: string, mateName?: string) {
  const name = titledMateId(pathname) ? mateName : undefined
  if (name && pathname.startsWith('/mates/')) return `캡슐 CAPSULE · ${name}`
  if (name && (pathname.startsWith('/connect/') || pathname.startsWith('/tour/call/'))) return `캡슐 CAPSULE · ${withParticle(name, '과', '와')} 연결 중`
  const fallback = pathname.startsWith('/rooms/') || pathname.startsWith('/mates/')
    ? '메이트'
    : pathname.startsWith('/study/') || pathname.startsWith('/connect/') || pathname.startsWith('/tour/call/')
      ? '연결'
      : pathname.startsWith('/reports/') || pathname.startsWith('/connections/') || pathname.startsWith('/capsules/')
        ? '연결 기록'
        : pathname.startsWith('/characters/')
          ? '내 메이트'
          : null
  const title = titles[pathname] ?? fallback
  return title ? `캡슐 CAPSULE · ${title}` : NOT_FOUND_TITLE
}
