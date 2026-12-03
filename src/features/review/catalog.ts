import type { SkeletonScreen } from '../../shared/lib/loading-screen.ts'
import { WITHDRAWAL_CONFIRMATION } from '../auth/withdrawal-confirmation.ts'
import type { FocusTotals } from '../demo/types.ts'

/**
 * One automatic step of a scenario (ReviewSetup.tsx). `optional`: when the element is not on screen right now the step
 * is skipped at once instead of waiting (e.g. 「채팅 열기」 exists only where the chat starts closed). `wait` with a
 * `selector` waits for that element (any text when `wait` is empty).
 */
export type ReviewStep =
  | { click: string; selector?: string; includes?: boolean; optional?: boolean }
  | { fill: string; value: string }
  | { wait: string; selector?: string }

/** A width the workbench opens the scenario at (its size presets, ReviewWorkbench.tsx). */
export type ReviewWidth = '1440' | '1280' | '960' | '900' | '720' | '640' | 'mobile'

export type ReviewScenario = {
  id: string
  title: string
  group: string
  path: string
  note: string
  guest?: boolean
  onboarding?: boolean
  empty?: boolean
  session?: 'recover' | 'study' | 'unknown'
  reports?: number[]
  cameraFocus?: FocusTotals
  /** Explicit mock of the missing beta account contract. Never enabled by the production entry point. */
  accountContract?: boolean
  /** Explicit mock of the missing mate detail/reset contracts. */
  mateContract?: boolean
  /** Explicit confirmed-message fixtures for reset cache verification. */
  mateHistory?: boolean
  /** Optional dedicated farewell line for connection leave dialog review. */
  farewellLine?: string
  fault?: string
  /** Whose connections the seeded records are (`reports`): 채린 unless this names 서도현 (server name 「서진」). */
  recordMate?: 'dohyun'
  /**
   * The login mate's own motion is what is reviewed (dozing, waking, following the cursor): the local Live2D model is
   * kept when local-assets/ has it. Every other preview shows the stills (no /__local-assets request).
   */
  liveMate?: boolean
  /** The call's 60-second heartbeat comes every few seconds instead (review only), so its answer shows at once. */
  fastHeartbeat?: boolean
  loading?: SkeletonScreen | 'auth' | 'credits' | 'invite' | 'my-mates' | 'records'
  loginNext?: string
  /** A Kakao sign-up ticket in the preview's session storage (the consent screen's entry): live, or already expired. */
  kakaoSignup?: 'active' | 'expired'
  steps?: ReviewStep[]
  /** The shared component showcase (ComponentShowcase.tsx): the real Dialog and NotificationStack, no app. */
  showcase?: boolean
  /** The PIP window preview (PipShowcase.tsx): the real ConnectionPip in boxes of a PIP window's size, no app. */
  pipPreview?: boolean
  /**
   * The width the workbench switches to when this scenario is chosen (the phone-only mobile notice, a narrow-window
   * layout); others keep the width the reviewer picked.
   */
  defaultWidth?: ReviewWidth
}

const click = (text: string): ReviewStep => ({ click: text })
const fill = (selector: string, value: string): ReviewStep => ({ fill: selector, value })
const fillBirthDate = (value: string): ReviewStep[] => {
  const [y = '', m = '', d = ''] = value.split('-')
  return [fill('input[name="birthYear"]', y), fill('input[name="birthMonth"]', m), fill('input[name="birthDay"]', d)]
}
const login = [fill('input[name="email"]', 'review@example.invalid'), fill('input[name="password"]', 'Review-only-2026!'), click('로그인')]
const signup = [fill('input[name="email"]', 'review@example.invalid'), fill('input[name="password"]', 'Review-only-2026!'), fill('input[name="confirmPassword"]', 'Review-only-2026!'), fill('input[name="nickname"]', '문구 검토'), ...fillBirthDate('2000-01-01'), { click: '', selector: 'input[name="agreeTerms"]' }, { click: '', selector: 'input[name="agreePrivacy"]' }, { click: '', selector: 'input[name="agree-PRIVACY_COLLECTION"]' }, click('회원가입'), { wait: '이메일 인증' }] satisfies ReviewStep[]
const account = [click('계정 설정 열기')] satisfies ReviewStep[]
const security = [...account, click('보안')] satisfies ReviewStep[]
// The withdrawal confirmation is open from the start on the security tab (no button to unfold it).
const withdraw = [...security, fill('input[name="withdrawalConfirmation"]', WITHDRAWAL_CONFIRMATION)] satisfies ReviewStep[]
/**
 * The call's chat opened: it starts open above 960px and closed at 960px and below (ConnectionPage), so wait for the
 * dock and press 「채팅 열기」 only when it is there.
 */
const openChat = [{ wait: '', selector: 'button[aria-label="채팅 열기"], button[aria-label="채팅 닫기"]' }, { click: '채팅 열기', optional: true }] satisfies ReviewStep[]
const connectWithChat = [click('연결하기'), ...openChat] satisfies ReviewStep[]
const resetMenu = [...connectWithChat, click('채팅 메뉴'), click('대화 초기화')] satisfies ReviewStep[]
const passwordRequest = [...security, fill('input[name="email"]', 'review@example.invalid'), click('재설정 링크 받기')] satisfies ReviewStep[]

export const reviewScenarios: ReviewScenario[] = [
  { id: 'welcome', group: '로그인·가입', title: '로그인 시작', path: '/login', guest: true, note: '카카오·이메일 선택(지금 운영). 백엔드 a′ 배포(2026-11-29)로 KAKAO_SIGNUP_CONSENT_SCREEN=true: 카카오 버튼 아래 약관 고지 없음, 처음 카카오 사용자는 약관 동의 화면(/login/kakao-terms)에서 동의' },
  { id: 'welcome-kakao-notice', group: '로그인·가입', title: '로그인 시작 · 약관 고지(a′ 이전, 롤백 대비)', path: '/login', guest: true, fault: 'kakao-consent-off', note: 'KAKAO_SIGNUP_CONSENT_SCREEN=false(백엔드 a′ 배포 전의 화면, 2026-11-29부터 운영에서 쓰지 않음. 되돌릴 때를 위해 남김): 「시작하면 [이용약관], [개인정보 처리방침], [개인정보 수집 및 이용]에 동의해요.」 고지' },
  { id: 'login', group: '로그인·가입', title: '이메일 로그인', path: '/login?mode=login', guest: true, note: '기본 입력·비밀번호 찾기' },
  { id: 'login-doze', group: '로그인·가입', title: '로그인 · 졸고 있는 채린', path: '/login', guest: true, liveMate: true, note: '노트북 앞에서 꾸벅꾸벅 조는 채린(큰 Z, 「채린을 눌러 깨워 보세요」 안내). 다가가거나 누르거나 키를 누르면, 또는 10초 뒤 스스로 깸' },
  { id: 'login-doze-awake', group: '로그인·가입', title: '로그인 · 깬 채린', path: '/login?doze=awake', guest: true, liveMate: true, note: '깨어나 웃으며 「앗, 왔어? 기다리고 있었어.」라고 인사한 상태(다시 보기 버튼 포함). Live2D가 있으면 커서를 따라봄' },
  { id: 'login-doze-static', group: '로그인·가입', title: '로그인 · 정지 이미지 경로', path: '/login?static=1', guest: true, note: 'Live2D 없이 조는 모습 → 하품 → 웃음 정지 이미지 크로스페이드. 운영(로그인 메이트 API 전)과 움직임 줄이기에서 보이는 화면' },
  { id: 'login-error', group: '로그인·가입', title: '로그인 실패', path: '/login?mode=login', guest: true, fault: 'login', steps: login, note: '잘못된 인증정보 안내' },
  { id: 'login-locked', group: '로그인·가입', title: '로그인 잠금', path: '/login?mode=login', guest: true, fault: 'locked', steps: login, note: '반복 실패·5분 뒤 재시도' },
  { id: 'signup', group: '로그인·가입', title: '회원가입', path: '/login?mode=signup', guest: true, note: '입력 항목·약관 동의(GET /terms 그대로: [필수] 이용약관·개인정보 처리방침·개인정보 수집 및 이용, [선택] 마케팅 정보 수신)' },
  { id: 'signup-errors', group: '로그인·가입', title: '가입 입력 오류', path: '/login?mode=signup', guest: true, steps: [click('회원가입')], note: '필수 입력·약관 누락 문구(필수 약관마다 「…에 동의해 주세요.」)' },
  { id: 'verification', group: '로그인·가입', title: '이메일 인증', path: '/login?mode=signup', guest: true, accountContract: true, steps: signup, note: '신규 계정 계약 모의 포트: 인증번호·남은 시간·재전송' },
  { id: 'verification-expired', group: '로그인·가입', title: '인증 시간 만료', path: '/login?mode=signup', guest: true, accountContract: true, fault: 'verification-expired', steps: signup, note: '신규 계정 계약 모의 포트: 1초 뒤 만료 안내 표시' },
  { id: 'verification-wrong', group: '로그인·가입', title: '인증번호 오류', path: '/login?mode=signup', guest: true, accountContract: true, fault: 'verification', steps: [...signup, fill('input[autocomplete="one-time-code"]', '001234'), click('인증하고 가입하기')], note: '신규 계정 계약 모의 포트: 잘못된 코드·입력 유지' },
  { id: 'signup-underage', group: '로그인·가입', title: '가입 · 만 14세 미만', path: '/login?mode=signup', guest: true, steps: [...signup.slice(0, -2), ...fillBirthDate('2020-01-01'), click('회원가입')], note: '문서의 연령 오류 문구·서버 요청 없음' },
  { id: 'terms', group: '로그인·가입', title: '이용약관', path: '/login?mode=signup', guest: true, steps: [click('이용약관 보기')], note: '실제 저장된 약관 전문과 모달(회원가입의 보기)' },
  { id: 'privacy', group: '로그인·가입', title: '개인정보 처리방침', path: '/login?mode=signup', guest: true, steps: [click('개인정보 처리방침 보기')], note: '실제 저장된 개인정보 처리방침 전문(회원가입의 보기)' },
  { id: 'privacy-collection', group: '로그인·가입', title: '개인정보 수집 및 이용 동의', path: '/login?mode=signup', guest: true, steps: [click('개인정보 수집 및 이용 동의 보기')], note: '2026-11-29 서버에 추가된 필수 약관(PRIVACY_COLLECTION) 본문 모달(회원가입의 보기). 로컬 mock은 예시 본문' },
  { id: 'reset-request', group: '비밀번호·카카오', title: '비밀번호 찾기', path: '/login?mode=forgot-password', guest: true, note: '메일 요청 입력 화면' },
  { id: 'reset-requested', group: '비밀번호·카카오', title: '재설정 메일 접수', path: '/login?mode=forgot-password', guest: true, steps: [fill('input[name="email"]', 'review@example.invalid'), click('재설정 링크 받기')], note: '가상 202·메일 발송 없이 접수 안내' },
  { id: 'reset-form', group: '비밀번호·카카오', title: '새 비밀번호', path: '/password/reset?token=review-reset', guest: true, note: '유효한 가상 링크·비밀번호 확인' },
  { id: 'reset-missing', group: '비밀번호·카카오', title: '재설정 링크 없음', path: '/password/reset', guest: true, note: '누락 링크·다시 받기' },
  { id: 'reset-invalid', group: '비밀번호·카카오', title: '만료된 재설정 링크', path: '/password/reset?token=review-reset', guest: true, fault: 'reset', steps: [fill('input[name="password"]', 'Review-new-2026!'), fill('input[name="confirmPassword"]', 'Review-new-2026!'), click('비밀번호 변경하기')], note: '서버가 토큰을 거절한 경우' },
  { id: 'reset-done', group: '비밀번호·카카오', title: '비밀번호 변경 완료', path: '/password/reset?token=review-reset', guest: true, steps: [fill('input[name="password"]', 'Review-new-2026!'), fill('input[name="confirmPassword"]', 'Review-new-2026!'), click('비밀번호 변경하기')], note: '변경 성공 안내·로그인 버튼으로 직접 이동' },
  { id: 'kakao-loading', group: '비밀번호·카카오', title: '카카오 처리 중', path: '/oauth/kakao?code=review-code&state=review-state', guest: true, fault: 'kakao-pending', loading: 'auth', note: '인증 결과 확인 전: 로고·공통 로딩' },
  { id: 'kakao-onboarding-loading', group: '비밀번호·카카오', title: '카카오 · 프로필 선택 로딩', path: '/oauth/kakao?code=review-code&state=review-state', guest: true, onboarding: true, fault: 'avatars-pending', loading: 'onboarding', note: '프로필 설정이 필요한 계정: 아바타 데이터 대기' },
  { id: 'kakao-home-loading', group: '비밀번호·카카오', title: '카카오 · 홈 로딩', path: '/oauth/kakao?code=review-code&state=review-state', guest: true, fault: 'home-pending', loading: 'home', note: '프로필 설정 완료 계정: 홈 데이터 대기' },
  { id: 'kakao-account-loading', group: '비밀번호·카카오', title: '카카오 · 계정 설정 로딩', path: '/oauth/kakao?code=review-code&state=review-state', guest: true, fault: 'home-pending', loading: 'home', loginNext: '/?account=profile', note: '계정 설정을 열기 전 홈 배경의 데이터를 기다리는 경우' },
  { id: 'kakao-new', group: '비밀번호·카카오', title: '카카오 · 프로필 설정으로 이동', path: '/oauth/kakao?code=review-code&state=review-state', guest: true, onboarding: true, note: '공통 로딩 → 프로필 선택 스켈레톤 → 프로필 선택' },
  { id: 'kakao-home', group: '비밀번호·카카오', title: '카카오 · 홈으로 이동', path: '/oauth/kakao?code=review-code&state=review-state', guest: true, note: '공통 로딩 → 홈 스켈레톤 → 홈' },
  { id: 'kakao-return', group: '비밀번호·카카오', title: '카카오 · 계정 설정으로 이동', path: '/oauth/kakao?code=review-code&state=review-state', guest: true, loginNext: '/?account=profile', note: '공통 로딩 → 홈 스켈레톤 → 홈 위의 계정 설정 창' },
  { id: 'beta-waitlist', group: '비밀번호·카카오', title: '정원 초과 · 출시 알림 신청', path: '/login?mode=waitlist', guest: true, note: '4 · 6의 403 BETA_FULL 뒤 화면: 이메일 입력 → 45' },
  { id: 'beta-waitlist-done', group: '비밀번호·카카오', title: '정원 초과 · 신청 완료', path: '/login?mode=waitlist', guest: true, steps: [fill('input[name="email"]', 'review@example.invalid'), click('출시 알림 받기')], note: '45 204(이미 신청한 이메일도 같음) 뒤 안내' },
  { id: 'beta-waitlist-invalid', group: '비밀번호·카카오', title: '정원 초과 · 잘못된 이메일', path: '/login?mode=waitlist', guest: true, steps: [fill('input[name="email"]', 'review@'), click('출시 알림 받기')], note: '이메일 형식 오류(45 400 INVALID_EMAIL과 같은 문구)' },
  { id: 'kakao-beta-full', group: '비밀번호·카카오', title: '카카오 · 정원 초과', path: '/oauth/kakao?code=review-code&state=review-state', guest: true, fault: 'beta-full', note: '6의 403 BETA_FULL → 출시 알림 신청 화면' },
  { id: 'kakao-signup-required', group: '비밀번호·카카오', title: '카카오 첫 가입 · 동의 화면으로', path: '/oauth/kakao?code=new-review&state=review-state', guest: true, note: '6의 403 KAKAO_SIGNUP_REQUIRED → 가입 확인값은 이 탭 세션에만 두고 /login/kakao-terms로 이동' },
  { id: 'kakao-terms-consent', group: '비밀번호·카카오', title: '카카오 첫 가입 · 약관 동의', path: '/login/kakao-terms', guest: true, kakaoSignup: 'active', note: '초기 상태: 전체 동의·필수 3종(이용약관·개인정보 처리방침·개인정보 수집 및 이용)·선택 1종(마케팅) 꺼짐, 「동의하고 시작하기」 비활성' },
  { id: 'kakao-terms-all', group: '비밀번호·카카오', title: '카카오 첫 가입 · 전체 동의', path: '/login/kakao-terms', guest: true, kakaoSignup: 'active', steps: [{ click: '', selector: 'input[aria-describedby$="-all-hint"]' }], note: '전체 동의로 필수 3종과 선택 1종이 함께 켜지고 버튼 활성' },
  { id: 'kakao-terms-view', group: '비밀번호·카카오', title: '카카오 첫 가입 · 약관 보기', path: '/login/kakao-terms', guest: true, kakaoSignup: 'active', steps: [click('이용약관 보기')], note: '동의 화면의 보기 → 기존 약관 모달(동의할 그 버전의 본문)' },
  { id: 'kakao-terms-pending', group: '비밀번호·카카오', title: '카카오 첫 가입 · 처리 중', path: '/login/kakao-terms', guest: true, kakaoSignup: 'active', fault: 'kakao-signup-pending', steps: [{ click: '', selector: 'input[aria-describedby$="-all-hint"]' }, click('동의하고 시작하기')], note: '가입 요청 대기: 버튼 로딩·체크박스 잠금(중복 제출 없음)' },
  { id: 'kakao-terms-expired', group: '비밀번호·카카오', title: '카카오 첫 가입 · 시간 만료', path: '/login/kakao-terms', guest: true, kakaoSignup: 'expired', note: '가입 확인값 만료 → 안내와 「카카오 로그인」' },
  { id: 'kakao-terms-invalid', group: '비밀번호·카카오', title: '카카오 첫 가입 · 확인 불가', path: '/login/kakao-terms', guest: true, kakaoSignup: 'active', fault: 'kakao-signup-invalid', steps: [{ click: '', selector: 'input[aria-describedby$="-all-hint"]' }, click('동의하고 시작하기')], note: '가입 단계의 401 SIGNUP_TOKEN_INVALID → 「카카오 로그인」' },
  { id: 'kakao-terms-changed', group: '비밀번호·카카오', title: '카카오 첫 가입 · 약관 변경', path: '/login/kakao-terms', guest: true, kakaoSignup: 'active', fault: 'kakao-signup-terms', steps: [{ click: '', selector: 'input[aria-describedby$="-all-hint"]' }, click('동의하고 시작하기')], note: '가입 단계의 400 TERMS_NOT_AGREED → 약관을 다시 불러오고 동의를 처음부터' },
  { id: 'kakao-terms-beta-full', group: '비밀번호·카카오', title: '카카오 첫 가입 · 정원 초과', path: '/login/kakao-terms', guest: true, kakaoSignup: 'active', fault: 'beta-full', steps: [{ click: '', selector: 'input[aria-describedby$="-all-hint"]' }, click('동의하고 시작하기')], note: '가입 단계의 403 BETA_FULL → 출시 알림 신청 화면' },
  { id: 'kakao-failed', group: '비밀번호·카카오', title: '카카오 인증 실패', path: '/login?notice=kakao-expired', guest: true, note: '만료·사용된 코드 오류' },
  { id: 'kakao-cancelled', group: '비밀번호·카카오', title: '카카오 동의 취소', path: '/login?notice=kakao-cancelled', guest: true, note: '사용자가 동의를 취소한 경우' },
  { id: 'kakao-invalid', group: '비밀번호·카카오', title: '카카오 요청 확인 불가', path: '/login?notice=kakao-invalid-request', guest: true, note: '요청 상태·인가 코드 누락 안내' },
  { id: 'kakao-terms', group: '비밀번호·카카오', title: '카카오 필수 약관 누락', path: '/login?notice=kakao-terms-required', guest: true, note: '필수 동의 정보를 확인하지 못한 경우' },
  { id: 'kakao-error', group: '비밀번호·카카오', title: '카카오 로그인 오류', path: '/login?notice=kakao-failed', guest: true, note: '일반 로그인 실패 안내' },
  { id: 'onboarding', group: '온보딩·홈', title: '아바타 선택', path: '/onboarding', onboarding: true, note: '닉네임·아바타·기본 아바타 선택' },
  { id: 'onboarding-loading', group: '온보딩·홈', title: '프로필 선택 로딩', path: '/onboarding', onboarding: true, fault: 'avatars-pending', loading: 'onboarding', note: '계정 확인 후 아바타 데이터 대기' },
  { id: 'onboarding-beta', group: '온보딩·홈', title: '카카오 가입 · 생년월일', path: '/onboarding', onboarding: true, accountContract: true, note: '신규 계정 계약 모의 포트: 생년월일 입력·아바타 저장' },
  { id: 'email-onboarding', group: '온보딩·홈', title: '이메일 가입 · 아바타 선택', path: '/onboarding', onboarding: true, accountContract: true, note: '모의 포트에 가입 시 생년월일이 저장된 경우 재입력 없음' },
  { id: 'onboarding-error', group: '온보딩·홈', title: '온보딩 저장 실패', path: '/onboarding', onboarding: true, accountContract: true, fault: 'profile', steps: [...fillBirthDate('2000-01-01'), click('다음'), click('시작하기')], note: '신규 계정 계약 모의 포트: 저장 실패·입력 유지' },
  { id: 'home-first', group: '온보딩·홈', title: '홈 · 첫 방문', path: '/', note: '캡슐 메이트 탐색·서버 출시 메이트 목록' },
  { id: 'home-tutorial', group: '온보딩·홈', title: '홈 · 새 3단계 사용법', path: '/?tutorial=1', note: '최종 문서의 메이트 고르기·연결하기·연결 기록. 임의 대사와 미연동 기능 안내 없음' },
  { id: 'home-resume', group: '온보딩·홈', title: '홈 · 다시 연결', path: '/', session: 'recover', note: '진행 중인 연결이 있는 홈' },
  { id: 'home-empty', group: '온보딩·홈', title: '홈 · 메이트 없음', path: '/', empty: true, note: '11 mates가 빈 응답: 메이트 자리에 「메이트를 불러오지 못했어요」·「다시 시도」 카드(로컬 룸이나 가짜 카드로 채우지 않음)' },
  { id: 'mate-detail', group: '메이트·연결', title: '메이트 상세', path: '/mates/chaerin', note: '세계관·내 역할·인트로와 직접 연결' },
  { id: 'mate-detail-dohyun', group: '메이트·연결', title: '메이트 상세 · 서도현', path: '/mates/dohyun', note: '공개된 2번 메이트: 서도현의 메이트 색(230° 블루바이올렛)·떠다니는 캡슐·네온 링과 직접 연결. 채린 상세와 색 대비' },
  { id: 'connection-entry', group: '메이트·연결', title: '연결 · 직접 방문', path: '/connect/chaerin', note: '주소 방문만으로 세션을 만들지 않고 연결 버튼 제공' },
  { id: 'connection-active', group: '메이트·연결', title: '연결 중 · 채린', path: '/connect/chaerin', steps: [click('연결하기')], note: '준비·목표 시간 없이 기본 채팅·카메라·보기 전환·머리 세계관 칩 「EP.03 주말 오후의 카페」(친밀도 3단계에서 열린 가장 최근 세계관, 1100px 이하 숨김)' },
  { id: 'connection-active-dohyun', group: '메이트·연결', title: '연결 중 · 서도현', path: '/connect/dohyun', steps: [click('연결하기')], note: '서도현 통화: 블루바이올렛 포인트(대사창·채팅·도크)·헤더 관계 문구 「오랜 소꿉친구」·친밀도 칩. 900px은 채팅이 닫힌 채 시작·세계관 칩 「EP.03 커피 한 잔」' },
  { id: 'connection-start-error', group: '메이트·연결', title: '연결 · 시작 오류', path: '/connect/chaerin', fault: 'start', steps: [click('연결하기')], note: '서버 연결 실패와 재시도' },
  { id: 'connection-record', group: '메이트·연결', title: '연결 기록', path: '/connections/9001', cameraFocus: { observedMs: 1500000, focusedMs: 1380000, returns: 2 }, note: '연결 끊음 창·함께한 시간(연결 시간)·카메라로 함께한 시간·친밀도와 다시 연결' },
  { id: 'connection-record-levelup', group: '메이트·연결', title: '연결 기록 · 친밀도 단계 상승', path: '/connections/9001', cameraFocus: { observedMs: 1500000, focusedMs: 1380000, returns: 2 }, note: '친밀도 단계 상승(아는 사이 → 친구)·다음 단계 진행 막대·「새 세계관이 열렸어요 · EP.03 주말 오후의 카페」와 「세계관 보기」(내 메이트로)' },
  { id: 'connection-record-first-meet', group: '메이트·연결', title: '연결 기록 · 첫 연결(처음 만남)', path: '/connections/9001', cameraFocus: { observedMs: 1500000, focusedMs: 1380000, returns: 2 }, note: '첫 연결: 단계 상승 카드가 아니라 일반 기록 + 「새 세계관이 열렸어요 · EP.01」 줄(세계관 배경 썸네일, 누르면 세계관 창)' },
  { id: 'connection-record-camoff-chat', group: '메이트·연결', title: '연결 기록 · 카메라 꺼짐 + 대화 4번', path: '/connections/9001', note: '카메라를 켜지 않았고 대화는 4번 나눈 연결: 집중 「카메라 꺼짐」·대화 「4번」 목록, 친밀도 진행' },
  { id: 'connection-record-short', group: '메이트·연결', title: '연결 기록 · 5초 연결', path: '/connections/9001', cameraFocus: { observedMs: 5000, focusedMs: 5000, returns: 0 }, note: '아주 짧은 연결(5초): 히어로 숫자 「5초」, 대화 없음 「조용히 함께」' },
  { id: 'connection-record-nocam', group: '메이트·연결', title: '연결 기록 · 카메라 없음', path: '/connections/9001', note: '카메라 측정 없음·마무리 대사 없음·친밀도 값 없음 숨김 확인' },
  { id: 'connection-record-loading', group: '메이트·연결', title: '연결 기록 · 불러오는 중', path: '/connections/9001', fault: 'report-pending', loading: 'connection-record', note: '연결 끊음 창 스켈레톤' },
  { id: 'connection-record-credit-out', group: '메이트·연결', title: '연결 기록 · 크레딧 소진 안내', path: '/connections/9001', cameraFocus: { observedMs: 1500000, focusedMs: 1380000, returns: 2 }, note: '오늘 크레딧 소진 시 친구 초대 안내 표시' },
  { id: 'connection-record-error', group: '메이트·연결', title: '연결 기록 · 조회 실패', path: '/connections/9001', fault: 'report', note: '같은 창 안 오류 안내·다시 시도·홈 이동' },
  { id: 'connection-model-missing', group: '메이트·연결', title: '연결 · 모델 없음', path: '/connect/chaerin', fault: 'model-missing', steps: [click('연결하기')], note: '다른 모델이나 사진으로 연결 성공을 대신하지 않음' },
  { id: 'connection-model-ended-retry', group: '메이트·연결', title: '연결 · 모델 실패 뒤 서버 종료', path: '/connect/chaerin', fault: 'model-ended-retry', steps: [click('연결하기')], note: '모델 실패 뒤 재개하면 SESSION_ENDED. 종료된 임시 연결 제거·기록 조회·새 ID로 연결' },
  { id: 'connection-camera-error', group: '메이트·연결', title: '연결 · 카메라 거절', path: '/connect/chaerin', steps: [click('연결하기'), click('카메라 켜기')], note: '카메라 권한 거절 후 연결 유지' },
  { id: 'connection-chat-history', group: '메이트·연결', title: '연결 · 지난 대화 불러오기', path: '/connect/chaerin', fault: 'chat-history', steps: connectWithChat, note: '32: 채팅을 열면 지난 대화 첫 페이지(20줄), 맨 위로 올리면 이전 페이지. 답장에 마우스를 올리면 👍·👎·신고' },
  { id: 'connection-chat-empty', group: '메이트·연결', title: '연결 · 채팅 빈 상태', path: '/connect/chaerin', empty: true, steps: connectWithChat, note: '2026-11-28 채팅 P1: 처음 만난 메이트(지난 대화 없음). 캡슐·별 장식과 「채린에게 먼저 말 걸어 볼까요?」, 첫마디 칩(빠른 답장이 입력창 위에서 이리로 옮겨 옴). 첫마디를 누르면 내 말·사각 점 3개 답장 대기·머리 「입력 중」' },
  { id: 'connection-chat-typing', group: '메이트·연결', title: '연결 · 답장 대기(입력 중)', path: '/connect/chaerin', fault: 'message-pending', steps: [...connectWithChat, fill('textarea', '검토 메시지'), click('메시지 보내기')], note: '보낸 메시지의 답장이 오지 않는 동안: 내 말 아래 사각 점 3개(답장 대기)와 채팅 머리 「입력 중」이 그대로 머묾(28 응답 대기 고정)' },
  { id: 'connection-reply-report', group: '메이트·연결', title: '연결 · 답장 신고', path: '/connect/chaerin', fault: 'chat-history', steps: [...connectWithChat, { click: '신고', selector: '.reply-action' }], note: '41: 사유 4개(기타는 300자 이하 직접 입력)·이미 신고한 답장은 409 뒤 접힘 처리' },
  { id: 'connection-credit-short', group: '메이트·연결', title: '연결 · 고급 모드 크레딧 부족', path: '/connect/chaerin', fault: 'credit-short', steps: [...connectWithChat, { click: '고급 ·', includes: true }, fill('textarea', '검토 메시지'), click('메시지 보내기')], note: '409 CREDIT_INSUFFICIENT: 「크레딧이 부족해요」·기본 모드로 계속(입력 그대로 다시 보냄)·친구 초대로 받기' },
  { id: 'connection-voice-off', group: '메이트·연결', title: '연결 · 메이트 음성 꺼짐(기본)', path: '/connect/chaerin', steps: [click('연결하기')], note: '서버 voiceEnabled 기본값이 켜짐이어도 직접 켜기 전엔 꺼짐: 도크 「메이트 음성 켜기」(헤드폰, aria-pressed false), 메시지는 tts: false' },
  { id: 'connection-voice-on', group: '메이트·연결', title: '연결 · 메이트 음성 켬', path: '/connect/chaerin', steps: [click('연결하기'), click('메이트 음성 켜기')], note: '도크로 켬: 「메이트 음성 끄기」(aria-pressed true), 처음 한 번 「메이트 목소리로 답해요 · 답장마다 20 크레딧」 안내, 설정 스위치도 같은 값' },
  { id: 'connection-voice-reply', group: '메이트·연결', title: '연결 · 음성 답장', path: '/connect/chaerin', steps: [...connectWithChat, click('메이트 음성 켜기'), fill('textarea', '검토 메시지'), click('메시지 보내기')], note: '28 tts: 가짜 음성(테스트 톤 mp3 조각 3개)을 끊김 없이 이어 재생, 입 모양이 음량을 따라감. 브라우저가 소리를 막으면 오른쪽 위 「소리 켜기」' },
  { id: 'connection-voice-missing', group: '메이트·연결', title: '연결 · 음성 못 받음', path: '/connect/chaerin', fault: 'voice-missing', steps: [...connectWithChat, click('메이트 음성 켜기'), fill('textarea', '검토 메시지'), click('메시지 보내기')], note: '서버가 음성을 냈다고 했지만(done.voice true, 20 차감) 조각 없이 audio_end {chunks:0, complete:false}(2026-11-29 운영): 「목소리를 불러오지 못해 이번 답장은 글로만 보여 드려요.」 통화당 한 번' },
  { id: 'connection-stream-internal', group: '메이트·연결', title: '연결 · 답장 중 내부 형식', path: '/connect/chaerin', fault: 'internal-format', steps: [...connectWithChat, fill('textarea', '검토 메시지'), click('메시지 보내기')], note: '28 reply 하나가 「표정: 기본\\n지문: …\\n말:」로 옴(2026-11-29 운영): 화면에는 보이지 않고 앞 대사를 유지, 「말:」 뒤만 대사로' },
  { id: 'connection-voice-fallback', group: '메이트·연결', title: '연결 · 음성 크레딧 부족', path: '/connect/chaerin', fault: 'voice-short', steps: [...connectWithChat, click('메이트 음성 켜기'), fill('textarea', '검토 메시지'), click('메시지 보내기')], note: '음성을 요청했지만 크레딧이 모자라 글로만 온 답장(done.voice false): 「크레딧이 모자라 이번 답장은 글로만 보여 드려요.」 한 번' },
  { id: 'connection-message-error', group: '메이트·연결', title: '연결 · 답장 실패', path: '/connect/chaerin', fault: 'message', steps: [...connectWithChat,fill('textarea','검토 메시지'),click('메시지 보내기')], note: '입력 유지·재시도' },
  { id: 'connection-finish', group: '메이트·연결', title: '연결 · 끊기 확인', path: '/connect/chaerin', steps: [click('연결하기'),click('연결 끊기')], note: '끊기·계속하기 (전용 끊기 멘트 없음)' },
  { id: 'connection-finish-with-line', group: '메이트·연결', title: '연결 · 끊기 확인(전용 멘트)', path: '/connect/chaerin', farewellLine: '잠깐 쉬고 와도 괜찮아. 여기서 기다리고 있을게.', steps: [click('연결하기'),click('연결 끊기')], note: '전용 끊기 멘트 필드가 있을 때만 말풍선 표시' },
  { id: 'connection-finish-error', group: '메이트·연결', title: '연결 · 종료 실패', path: '/connect/chaerin', fault: 'end', steps: [click('연결하기'),click('연결 끊기'),{click:'연결 끊기',selector:'.app-dialog button'}], note: '실패 후 연결 유지·재시도' },
  { id: 'connection-record-after-call', group: '메이트·연결', title: '연결 끊은 직후 · 연결 기록', path: '/connect/chaerin', steps: [click('연결하기'), click('연결 끊기'), { click: '연결 끊기', selector: '.app-dialog button' }, { wait: '', selector: '.capsule-record-card' }], note: '통화에서 「연결 끊기」로 나온 화면(hangup 진입): 사이트 헤더(빵부스러기·계정) 없이 화면 전체가 기록, 나가는 길은 카드의 「홈으로」(불러오는 중에도 표시)·「다시 연결하기」. 내 기록에서 연 기록(connection-record)은 헤더 유지. 새로고침하면 진입 정보가 없어 헤더가 돌아옴' },
  { id: 'connection-ended-heartbeat', group: '메이트·연결', title: '연결 · 서버 종료 알림', path: '/connect/chaerin', fault: 'server-ended-heartbeat', steps: [click('연결하기')], note: '다음 heartbeat에서 기존 SESSION_ENDED 응답. 중복 종료 없이 실제 보고서 조회로 전환' },
  { id: 'connection-ended-event', group: '메이트·연결', title: '연결 · 상태 전송 중 서버 종료', path: '/connect/chaerin', fault: 'server-ended-event', steps: [click('연결하기')], note: '상태 이벤트의 SESSION_ENDED 뒤 연결 상태·모델·미디어 정리' },
  { id: 'connection-ended-message', group: '메이트·연결', title: '연결 · 메시지 HTTP 종료 응답', path: '/connect/chaerin', fault: 'server-ended-message', steps: [click('연결하기')], note: '메시지를 보내면 409 SESSION_ENDED. 실패한 메시지 캐시는 제거' },
  { id: 'connection-stage-up', group: '메이트·연결', title: '연결 · 통화 중 친밀도 단계 상승', path: '/connect/chaerin', fault: 'stage-up', steps: [click('연결하기')], note: '16 relation 2단계(이름 없음)로 시작: 위 친밀도 칩 「아는 사이」. 첫 heartbeat(약 60초 뒤) 응답의 stageUp(Lv.3): 채팅이 열려 있으면 로그의 친밀도 줄, 닫혀 있으면 오른쪽 위 알림 「친밀도 3단계 · 친구 / 새 세계관이 열렸어요 · EP.03 주말 오후의 카페」·위 친밀도 칩도 바로 「친구」. 통화 배경·의상은 그대로' },
  { id: 'connection-stage-up-now', group: '메이트·연결', title: '연결 · 친밀도 상승 바로 보기', path: '/connect/chaerin', fault: 'stage-up', fastHeartbeat: true, steps: [click('연결하기'), { wait: '', selector: '.chat-log-stage-up, .connection-stage-up' }], note: 'connection-stage-up을 60초 기다리지 않고: heartbeat를 몇 초마다 보내(리뷰 전용) 첫 응답의 stageUp(Lv.3 친구)을 바로 반영. 1440은 채팅 로그의 분홍 친밀도 줄 「친밀도가 올랐어요 · 3단계 친구 / 새 세계관이 열렸어요 · EP.03 주말 오후의 카페」, 900(채팅 닫힘)은 오른쪽 위 알림 「친밀도 3단계 · 친구 / 새 세계관이 열렸어요 · EP.03 주말 오후의 카페」. 머리 세계관 칩도 「EP.02 단둘이 남은 야자실」 → 「EP.03 주말 오후의 카페」로 바뀜(1440)' },
  { id: 'connection-ended-stream', group: '메이트·연결', title: '연결 · SSE 도중 종료 응답', path: '/connect/chaerin', fault: 'server-ended-stream', steps: [click('연결하기')], note: 'HTTP 200 SSE error의 SESSION_ENDED도 연결 기록으로 전환' },
  { id: 'connection-ended-finish', group: '메이트·연결', title: '연결 · 끊기 요청 전 서버 종료', path: '/connect/chaerin', fault: 'server-ended-finish', steps: [click('연결하기')], note: '종료 요청이 이미 종료됨을 알리면 다시 /end를 보내지 않고 기록 조회' },
  { id: 'connection-ended-resume', group: '메이트·연결', title: '연결 · 이어가기 전 서버 종료', path: '/connect/chaerin', session: 'recover', fault: 'server-ended-resume', note: '진행 중 요약이 오래됐을 때 /resume의 종료 응답을 반영하고 보고서 조회' },
  { id: 'connection-ended-report', group: '메이트·연결', title: '연결 · 서버 종료 후 기록 조회 실패', path: '/connect/chaerin', fault: 'server-ended-report', steps: [click('연결하기')], note: '이미 끝난 연결을 복구하지 않고 기록 화면에서 조회 재시도' },
  { id: 'records', group: '내 기록', title: '내 기록 · 5주 기록(12건)', path: '/records', reports: [9001,9002,9003,9004,9005,9006,9007,9008,9009,9010,9011,9012], cameraFocus: {observedMs:1500000,focusedMs:1380000,returns:2}, note: '채린 기록 12건(최근 5주·이번 주 3일/하루 2회·카메라 꺼짐 2건·단계 상승 1건)·기본 보기 2D 잔디(주 7칸)' },
  { id: 'records-two-mates', group: '내 기록', title: '내 기록 · 메이트 2명 칩 필터', path: '/records', reports: [9001,9002,9003,9004,9005,9006,9007,9008,9009,9010,9011,9012], cameraFocus: {observedMs:1500000,focusedMs:1380000,returns:2}, note: '채린 8건·서도현 4건(세 번째마다 서도현)으로 2명 이상일 때의 메이트 칩 필터와 요약 확인' },
  { id: 'records-camoff', group: '내 기록', title: '내 기록 · 카메라 꺼짐 전용', path: '/records', reports: [9001,9002,9003,9004], note: '모든 기록이 카메라 꺼짐(함께한 시간 0)일 때 연결 시간 대체 요약과 안내 표시' },
  { id: 'records-past-empty', group: '내 기록', title: '내 기록 · 지난주 기록 없음', path: '/records?period=week&offset=-1', reports: [9001,9002], cameraFocus: {observedMs:1500000,focusedMs:1380000,returns:2}, note: '기록이 없는 지난주로 이동한 상태·날짜 이동과 이번 주로 복귀 유지' },
  { id: 'records-grid-month', group: '내 기록', title: '내 기록 · 2D 잔디 월', path: '/records?period=month', reports: [9001,9002,9003,9004,9005,9006,9007,9008,9009,9010,9011,9012], cameraFocus: {observedMs:1500000,focusedMs:1380000,returns:2}, note: '월 달력 7열 잔디·칸 진하기 = 그날 함께한 시간(없음/30분 미만/30분+/1시간+/2시간+)·오늘은 점·「적음 ▢ 많음」 범례' },
  { id: 'records-grid-year', group: '내 기록', title: '내 기록 · 2D 잔디 연', path: '/records?period=year', reports: [9001,9002,9003,9004,9005,9006,9007,9008,9009,9010,9011,9012], cameraFocus: {observedMs:1500000,focusedMs:1380000,returns:2}, note: '열 = 주, 행 = 요일(월·수·금 라벨), 위에 월 라벨·미래 날짜는 흐리게 비활성·칸을 누르면 그날 기록 카드' },
  { id: 'records-25d-year', group: '내 기록', title: '내 기록 · 2.5D 연(유리 기둥)', path: '/records?period=year', reports: [9001,9002,9003,9004,9005,9006,9007,9008,9009,9010,9011,9012], cameraFocus: {observedMs:1500000,focusedMs:1380000,returns:2}, steps: [click('2.5D')], note: '연 2.5D도 주·월과 같은 유리 기둥(기간의 가장 긴 날 기준 높이)·달을 누르면 그 달' },
  { id: 'records-loading', group: '내 기록', title: '내 기록 · 불러오는 중', path: '/records', loading: 'records', note: '로컬 미리보기용: 창 내부 스켈레톤 상태' },
  { id: 'my-mates', group: '내 메이트', title: '내 메이트 · 기본(연결 1번)', path: '/mates/me', mateContract: true, reports: [9001], cameraFocus: { observedMs: 1500000, focusedMs: 1380000, returns: 2 }, note: '위에서 내려다본 캡슐 바닥 장면(캡슐이 쏟아진 뒤 카드가 떨어져 내려앉음)과 오른쪽 함께한 시간 열·서버 보고서 1개(연결 1번 = 캡슐 여러 개)·해금 정보 없음: 개발에서는 샘플 친밀도·세계관(기획 예시), 운영(api)은 서버 단계·세계관 「준비 중」, ?features=off는 개발에서 카드 없는 모습' },
  { id: 'my-mates-full', group: '내 메이트', title: '내 메이트 · 전체(연결 7번·세계관 3/5)', path: '/mates/me', mateContract: true, reports: [9001, 9002, 9003, 9004, 9005, 9006, 9007], cameraFocus: { observedMs: 1500000, focusedMs: 1380000, returns: 2 }, note: '서버 계약 전 디자인 확인용: 연결 7번(연결 시간만큼 캡슐 묶음)·누운 한 면 카드(이름·처음 만난 날)·오른쪽 열의 함께한 시간·친밀도 카드(Lv.3)·세계관 카드(3/5)·최근 캡슐(열 높이에 맞춰 1440×900·1280×800은 1줄, 나머지는 열이 담는 만큼, 제목 줄 버튼은 「전체 보기」)·보이스 대사는 숨김' },
  { id: 'my-mates-dohyun', group: '내 메이트', title: '내 메이트 · 서도현', path: '/mates/me?mate=dohyun', recordMate: 'dohyun', reports: [9001, 9002, 9003], cameraFocus: { observedMs: 1500000, focusedMs: 1380000, returns: 2 }, note: '서도현과 연결 3번: 서도현 색 캡슐 바닥(파란빛)·카드·함께한 시간 열·세계관. 채린과 색 대비' },
  { id: 'my-mates-short-connection', group: '내 메이트', title: '내 메이트 · 1분 미만 연결', path: '/mates/me', reports: [9001, 9002], cameraFocus: { observedMs: 1500000, focusedMs: 1380000, returns: 2 }, note: '연결 2번 중 하나가 45초(「0분」, 시작 직후 취소): 그 연결은 캡슐 0개·최근 캡슐 목록에서 빠지고, 25분 연결의 캡슐만 바닥에 쌓임(2026-11-28 1분 미만 규칙)' },
  // 세계관 (mate-worlds.ts): the stage opens the five places; development shows the planning examples, api mode 「준비 중」.
  { id: 'my-mates-world-0', group: '내 메이트', title: '내 메이트 · 세계관 0/5(연결 전)', path: '/mates/me', empty: true, note: '연결 0번: 아직 만나지 않아 다섯 세계관 모두 잠김·「EP.01 · 노을 진 방과 후 교실」 「첫 연결 후 열려요」' },
  { id: 'my-mates-world-3', group: '내 메이트', title: '내 메이트 · 세계관 3/5', path: '/mates/me?affinity=3', mateContract: true, reports: [9001], cameraFocus: { observedMs: 1500000, focusedMs: 1380000, returns: 2 }, note: 'Lv.3: 「EP.03 · 주말 오후의 카페」부터 보여 줌(카페 배경 썸네일·대사 예시 「이 집 딸기라떼 진짜 맛있거든? …」)·점 다섯 개 중 현재 단계 점이 길게' },
  { id: 'my-mates-world-5', group: '내 메이트', title: '내 메이트 · 세계관 5/5', path: '/mates/me?affinity=5', mateContract: true, reports: [9001], cameraFocus: { observedMs: 1500000, focusedMs: 1380000, returns: 2 }, note: 'Lv.5: 다섯 세계관 모두 열림(「EP.05 · 하얀 채린의 방」, 세계관마다 배경 그림)·다음 화살표 비활성' },
  { id: 'my-mates-world-first', group: '내 메이트', title: '내 메이트 · 세계관 EP.01(배경·의상 있음)', path: '/mates/me?affinity=3', mateContract: true, reports: [9001], cameraFocus: { observedMs: 1500000, focusedMs: 1380000, returns: 2 }, steps: [click('이전 세계관'), click('이전 세계관')], note: '「이전 세계관」 두 번: 「EP.01 · 노을 진 방과 후 교실」(노을 교실 배경 썸네일·「창밖 좀 봐. …노을 지네. 뭐, 그렇다고.」)·처음 칸에서 이전 화살표 비활성' },
  { id: 'my-mates-world-locked', group: '내 메이트', title: '내 메이트 · 잠긴 세계관', path: '/mates/me?affinity=3', mateContract: true, reports: [9001], cameraFocus: { observedMs: 1500000, focusedMs: 1380000, returns: 2 }, steps: [click('다음 세계관')], note: 'Lv.3에서 「다음 세계관」: 「EP.04 · 불 켜진 학교 도서관」 잠김(도서관 배경을 흐리게·자물쇠·「4단계에서 열려요」)' },
  { id: 'my-mates-world-detail', group: '내 메이트', title: '내 메이트 · 세계관 상세', path: '/mates/me?affinity=3', mateContract: true, reports: [9001], cameraFocus: { observedMs: 1500000, focusedMs: 1380000, returns: 2 }, steps: [click('이전 세계관'), click('이전 세계관'), { click: '세계관 자세히 보기', selector: 'button.mate-world-tile', includes: true }], note: '「EP.01 · 노을 진 방과 후 교실」 상세: 노을 교실 배경 크게와 전신 정지 그림(교복)·한 줄 소개(수업이 모두 끝난 교실에서 …)·장소 교실·의상 교복·「이런 말을 해요」 대사 예시' },
  { id: 'mate-reset-confirm', group: '메이트·연결', title: '연결 · 채팅 대화 초기화 확인', path: '/connect/chaerin', mateContract: true, mateHistory: true, steps: resetMenu, note: '2026-12-02: 통화 화면 채팅창 ⋯ 메뉴 → 대화 초기화(47): 지워지는 것(대화 기록·대화 맥락)·남는 것(친밀도·세계관·연결 기록·크레딧)·되돌릴 수 없음·통화는 그대로 이어짐 안내' },
  { id: 'mate-reset-error', group: '메이트·연결', title: '연결 · 채팅 대화 초기화 실패', path: '/connect/chaerin', mateContract: true, mateHistory: true, fault: 'mate-reset', steps: [...resetMenu, click('초기화하기')], note: '503: 창 안 오류 안내·메시지 캐시 보존·다시 누르면 성공' },
  { id: 'mate-reset-conflict', group: '메이트·연결', title: '연결 · 채팅 대화 초기화 거절(구버전 서버)', path: '/connect/chaerin', mateContract: true, mateHistory: true, fault: 'mate-conflict', steps: [...resetMenu, click('초기화하기')], note: '47의 409 CONNECTION_IN_PROGRESS(2026-12-02 이전 서버만): 경고 톤 「통화를 끝낸 뒤 초기화할 수 있어요」, 채팅은 그대로' },
  { id: 'my-mates-empty', group: '내 메이트', title: '내 메이트 · 연결 기록 없음', path: '/mates/me', empty: true, note: '연결 0번(서버 보고서 없음): 함께한 시간 0분·연결 0회·캡슐 0개, 친밀도 1단계 · 처음 만남, 세계관 「EP.01 · 노을 진 방과 후 교실」 잠김 「첫 연결 후 열려요」, 최근 캡슐 빈 상태 「아직 캡슐이 없어요.」와 「채린 만나러 가기」' },
  { id: 'my-mates-loading', group: '내 메이트', title: '내 메이트 · 불러오는 중', path: '/mates/me', loading: 'my-mates', note: '로컬 미리보기용: 창 내부 장면 스켈레톤' },
  { id: 'mate-preview', group: '메이트·연결', title: '메이트 상세 · 미리보기·목소리', path: '/mates/chaerin', mateContract: true, note: '신규 계약 모의 포트: 이미지 모델과 무음 WAV로 UI만 검토. 실제 제작물/서버 연동 아님' },
  { id: 'mate-load-error', group: '메이트·연결', title: '메이트 상세 · 조회 실패', path: '/mates/chaerin', mateContract: true, fault: 'mate-load', note: '조회 실패·다시 시도, 연결 자동 생성 없음' },
  { id: 'mate-model-error', group: '메이트·연결', title: '메이트 상세 · 모델 실패', path: '/mates/chaerin', mateContract: true, fault: 'mate-model', note: '미리보기 실패·재시도. 연결 모델과 별도 소유' },
  { id: 'mate-audio-error', group: '메이트·연결', title: '메이트 상세 · 샘플 재생 실패', path: '/mates/chaerin', mateContract: true, fault: 'mate-audio', note: '재생 오류·재시도·화면 이탈 시 정리' },
  { id: 'mate-coming-soon', group: '메이트·연결', title: '메이트 상세 · 공개 예정', path: '/mates/dohyun', fault: 'coming-soon', note: '31 comingSoon: 연결 대신 「공개 알림 받기」(46)' },
  { id: 'mate-coming-soon-requested', group: '메이트·연결', title: '메이트 상세 · 공개 알림 신청함', path: '/mates/dohyun', fault: 'coming-soon', steps: [click('공개 알림 받기')], note: '46 204 뒤 「공개되면 알려 드릴게요」(비활성)' },
  { id: 'home-coming-soon', group: '온보딩·홈', title: '홈 · 공개 예정 메이트 카드', path: '/', fault: 'coming-soon', note: '11 comingSoon: 「곧 만나요」, 연결 화살표 닫힘(상세로는 이동)' },
  { id: 'credits', group: '크레딧·초대', title: '내 크레딧 · 불러오기 실패', path: '/credits', fault: 'credits-error', note: '33 /credits 500: 오류·「다시 시도」' },
  { id: 'credits-filled', group: '크레딧·초대', title: '내 크레딧 · 내역 있음', path: '/credits', note: '33·34 로컬 서버: 남은 3,500(출석 1,500·초대 2,000), 최근 6일 중 4일 출석·사용·소멸·초대 내역. 내역 문구는 서버 그대로(「보이스 대화」만 「메이트 음성」으로 표시)' },
  { id: 'credits-more', group: '크레딧·초대', title: '내 크레딧 · 더 많은 활동 기록(커서)', path: '/credits', steps: [click('더 많은 활동 기록 보기')], note: '34 내역 45건 = 20·20·5 세 쪽. 「더 많은 활동 기록 보기」로 다음 커서 쪽을 이어 붙임(한 번 누른 상태: 40건)' },
  { id: 'credits-empty', group: '크레딧·초대', title: '내 크레딧 · 내역 없음', path: '/credits', note: '33 잔액 있음·34 items 0건: 빈 상태 문구' },
  { id: 'credits-activity-error', group: '크레딧·초대', title: '내 크레딧 · 내역 실패', path: '/credits', fault: 'credits-activity-error', note: '33은 정상, 34만 500: 내역 칸 안 오류·「다시 시도」' },
  { id: 'credits-loading', group: '크레딧·초대', title: '내 크레딧 · 불러오는 중', path: '/credits', fault: 'credits-pending', loading: 'credits', note: '33 응답 대기: 창 내부 스켈레톤' },
  { id: 'invite', group: '크레딧·초대', title: '친구 초대 · 불러오기 실패', path: '/credits/invite', fault: 'invite-error', note: '35 /referrals/me 500: 오류·「다시 시도」' },
  { id: 'invite-filled', group: '크레딧·초대', title: '친구 초대 · 진행 중', path: '/credits/invite', note: '35 로컬 서버: 코드 LOCALCAPSULE·보상 2명(캡슐 2칸)·첫 연결 전 1명·코드 입력 가능(마감일)' },
  { id: 'invite-empty', group: '크레딧·초대', title: '친구 초대 · 아직 없음', path: '/credits/invite', note: '35 rewardedCount 0·friends 없음: 3D 돔의 빈 슬롯 10칸·진행 줄 빈 캡슐 10개·친구 목록 숨김' },
  { id: 'invite-three', group: '크레딧·초대', title: '친구 초대 · 3명', path: '/credits/invite', note: '35 rewardedCount 3: 3D 돔에 캡슐 3개가 140ms 간격으로 떨어져 앉음(감속 모드는 앉은 채 정지)·진행 줄 채움 3개' },
  { id: 'invite-full', group: '크레딧·초대', title: '친구 초대 · 10명 달성', path: '/credits/invite', note: '35 rewardedCount 10·canEnterCode false: 3D 돔 10칸 모두 채움·목표 달성·코드 입력 닫힘' },
  { id: 'invite-loading', group: '크레딧·초대', title: '친구 초대 · 불러오는 중', path: '/credits/invite', fault: 'invite-pending', loading: 'invite', note: '35 응답 대기: 창 내부 스켈레톤' },
  { id: 'invite-link', group: '크레딧·초대', title: '친구 초대 · 초대 링크로 들어옴', path: '/credits/invite?ref=FRIEND1000', note: '?ref=(또는 /i/코드) → 받은 코드 칸에 넣고 39로 확인: 「민수」님 코드' },
  { id: 'invite-code-not-found', group: '크레딧·초대', title: '친구 초대 · 없는 코드', path: '/credits/invite', steps: [fill('.invite-redeem-form input', 'WRONG123'), click('받기')], note: '39 404 REFERRAL_CODE_NOT_FOUND: 입력칸 아래 문구' },
  { id: 'invite-code-self', group: '크레딧·초대', title: '친구 초대 · 내 코드', path: '/credits/invite', steps: [fill('.invite-redeem-form input', 'LOCALCAPSULE'), click('받기')], note: '36 REFERRAL_SELF(39는 주인만 알려 줌)' },
  { id: 'invite-code-expired', group: '크레딧·초대', title: '친구 초대 · 입력 기간 지남', path: '/credits/invite', fault: 'referral-expired', steps: [fill('.invite-redeem-form input', 'FRIEND1000'), click('받기')], note: '36 REFERRAL_EXPIRED: 문구 후 35를 다시 읽음' },
  { id: 'invite-code-same-device', group: '크레딧·초대', title: '친구 초대 · 같은 기기', path: '/credits/invite', fault: 'referral-same-device', steps: [fill('.invite-redeem-form input', 'FRIEND1000'), click('받기')], note: '36 REFERRAL_SAME_DEVICE' },
  { id: 'invite-code-already', group: '크레딧·초대', title: '친구 초대 · 이미 입력함', path: '/credits/invite', fault: 'referral-already', steps: [fill('.invite-redeem-form input', 'FRIEND1000'), click('받기')], note: '36 409 REFERRAL_ALREADY_ENTERED: 문구 후 35를 다시 읽음' },
  { id: 'invite-code-entered', group: '크레딧·초대', title: '친구 초대 · 코드 등록 완료', path: '/credits/invite', steps: [fill('.invite-redeem-form input', 'FRIEND1000'), click('받기')], note: '36 201 → 35 다시 읽기: 입력 닫힘·마스코트 응원' },
  { id: 'home-attendance', group: '크레딧·초대', title: '출석 · 받기 전', path: '/', note: '52 GET /api/attendance {checkedToday:false, cycleDay:4, cycleLength:14} → 4일차에 서서 「출석하고 [1,500] 받기」' },
  { id: 'home-attendance-done', group: '크레딧·초대', title: '출석 · 받은 뒤', path: '/', steps: [click('출석하고 1,500 크레딧 받기')], note: '53 POST 201 {granted:1500, cycleDay:5, credits} → 5일차로 걷기·칩이 응답 credits로 바로 갱신(+1,500 카운트업)·내 크레딧은 다음 방문에 다시 읽음' },
  { id: 'home-attendance-credits', group: '크레딧·초대', title: '출석 · 받기 전(이전 서버, credits)', path: '/', fault: 'credits', note: '출석 API 전 방식(되돌릴 때 대비): 서버가 /me에서 오늘 1,500을 이미 지급(attendanceGrantedNow). 34 ATTENDANCE 최근 6일 중 4일 → 4일째 발판, 칩은 1,500을 잠시 빼고 표시' },
  { id: 'home-attendance-credits-received', group: '크레딧·초대', title: '출석 · 받기 누름(이전 서버, credits)', path: '/', fault: 'credits', steps: [click('출석하고 1,500 크레딧 받기')], note: '버튼 → 5일차로 걷기·+1,500 칩 카운트업(서버 값 다시 읽지 않음)' },
  { id: 'app-loading', group: '온보딩·홈', title: '앱 로딩', path: '/', fault: 'bootstrap-pending', loading: 'auth', note: '로그인 상태 확인 전: 로고·공통 로딩' },
  { id: 'home-loading', group: '온보딩·홈', title: '홈 데이터 로딩', path: '/', fault: 'home-pending', loading: 'home', note: '홈으로 이동할 계정임을 확인한 뒤의 데이터 대기' },
  // Route skeletons (PageSkeleton.tsx), held: start-up waits for /home, so RouteLoading draws the address's screen.
  ...([['my-mates', '/mates/me', '내 메이트'], ['records', '/records', '내 기록'], ['credits', '/credits', '내 크레딧'], ['invite', '/credits/invite', '친구 초대'],
    ['mate', '/mates/chaerin', '메이트 상세'], ['connection-record', '/connections/9001', '연결 기록']] as const)
    .map(([screen, path, name]): ReviewScenario => ({ id: `route-skeleton-${screen}`, group: '화면 전환 스켈레톤', title: `${name} · 스켈레톤`, path, fault: 'home-pending', loading: screen, note: '화면 전환·새로고침 때의 라우트 스켈레톤(고정)' })),
  { id: 'app-error', group: '온보딩·홈', title: '앱 연결 실패', path: '/', fault: 'bootstrap', note: '홈 화면·연결 실패 알림·다시 연결하기' },
  { id: 'account-profile', group: '계정·공통', title: '계정 설정 · 프로필', path: '/', steps: account, note: '좌측 아바타·닉네임·메뉴와 우측 프로필 편집' },
  { id: 'account-profile-saved', group: '계정·공통', title: '계정 설정 · 프로필 저장', path: '/', steps: [...account, fill('dialog.account-settings-dialog input[name="nickname"]', '설정에서 저장한 이름'), click('프로필 저장')], note: '프로필 저장 후 좌측 닉네임 갱신' },
  { id: 'account-profile-error', group: '계정·공통', title: '계정 설정 · 프로필 저장 실패', path: '/', fault: 'profile', steps: [...account, fill('dialog.account-settings-dialog input[name="nickname"]', '설정에서 변경한 이름'), click('프로필 저장')], note: '오류 안내·작성 내용 유지·재시도' },
  { id: 'account-profile-beta', group: '계정·공통', title: '계정 설정 · 나에 대해', path: '/', accountContract: true, steps: account, note: '신규 계정 계약 모의 포트: 닉네임·나에 대해 입력/저장(호칭은 2026-11-26 결정으로 없앰)·실제 신규 API 아님' },
  { id: 'account-profile-nocontract', group: '계정·공통', title: '계정 설정 · 프로필(계약 없음)', path: '/', steps: account, note: 'saveBetaProfile 없음: 나에 대해 숨김' },
  { id: 'account-narrow', group: '계정·공통', title: '계정 설정 · 좁은 창 가로 탭', path: '/', defaultWidth: '640', accountContract: true, steps: account, note: '720px 미만 컨테이너에서 가로 탭·프로필 하단 로그아웃 전환' },
  { id: 'account-settings', group: '계정·공통', title: '계정 설정 · 설정', path: '/?account=settings', note: '메이트와 대화·메이트 음성(기본 꺼짐·켜면 답장마다 20 크레딧 안내·볼륨·속도)·마이크 · 카메라·미니 모드. 장치 목록 조회 시 권한 요청 없음' },
  { id: 'account-security', group: '계정·공통', title: '계정 설정 · 보안', path: '/', steps: security, note: '이메일 미리 채움·처음부터 펼친 회원탈퇴 확인 카드(포커스는 입력칸으로 가지 않음)' },
  { id: 'account-password-edit', group: '계정·공통', title: '보안 · 재설정 이메일 입력', path: '/', steps: security, note: '보안 탭에서 바로 보이는 이메일 입력·재설정 링크 요청' },
  { id: 'account-password-requested', group: '계정·공통', title: '보안 · 재설정 메일 접수', path: '/', steps: passwordRequest, note: '가상 202 응답·실제 메일 발송 없음' },
  { id: 'account-password-error', group: '계정·공통', title: '보안 · 재설정 메일 요청 실패', path: '/', fault: 'reset-request', steps: passwordRequest, note: '요청 실패·입력 유지·재시도' },
  { id: 'account-password-pending', group: '계정·공통', title: '보안 · 재설정 메일 요청 중', path: '/', fault: 'reset-request-pending', steps: passwordRequest, note: '로딩 스피너·중복 요청·탈퇴·닫기 방지' },
  { id: 'account-logout', group: '계정·공통', title: '계정 설정 · 로그아웃 버튼', path: '/', steps: account, note: '좌측 하단의 로그아웃 실행 버튼' },
  { id: 'account-logout-error', group: '계정·공통', title: '계정 설정 · 로그아웃 실패', path: '/', fault: 'logout', steps: [...account, { click: '로그아웃', selector: 'button[data-account-logout]' }], note: '좌측 하단의 실패 안내·재시도' },
  { id: 'withdraw', group: '계정·공통', title: '회원탈퇴 확인', path: '/', steps: security, note: '보안 탭의 탈퇴 확인 카드·문장 입력·입력 지우기(입력이 있을 때만)·탈퇴' },
  { id: 'withdraw-incorrect', group: '계정·공통', title: '탈퇴 · 확인 문장 불일치', path: '/', steps: [...security, fill('input[name="withdrawalConfirmation"]', '탈퇴합니다')], note: '지정한 문장과 다르면 탈퇴 버튼 비활성화' },
  { id: 'withdraw-conflict', group: '계정·공통', title: '탈퇴 · 진행 중 공부', path: '/', fault: 'withdraw-conflict', steps: [...withdraw, click('회원탈퇴')], note: '409·공부를 먼저 마치라는 안내' },
  { id: 'withdraw-error', group: '계정·공통', title: '탈퇴 실패', path: '/', fault: 'withdraw', steps: [...withdraw, click('회원탈퇴')], note: '서버 오류·계정 유지' },
  { id: 'withdraw-pending', group: '계정·공통', title: '탈퇴 처리 중', path: '/', fault: 'withdraw-pending', steps: [...withdraw, click('회원탈퇴')], note: '로딩·중복 클릭·닫기 방지' },
  { id: 'withdraw-done', group: '계정·공통', title: '탈퇴 완료', path: '/login?notice=account-withdrawn', guest: true, note: '로그인 화면의 완료 안내' },
  { id: 'records-empty', group: '내 기록', title: '내 기록 · 기록 없음', path: '/records', empty: true, note: '아직 함께한 기록이 없는 빈 상태: 빈 유리병 바닥과 떠 있는 캡슐 하나(3D, 4초 숨쉬기, 「메이트 만나러 가기」에 포인터를 올리면 튐; WebGL 없음은 정지 그림)·홈 이동 버튼' },
  { id: 'notifications', group: '계정·공통', title: '알림 · 목록', path: '/', steps: [{ click: '알림 · 안 읽은 알림', includes: true }], note: '43 · 44: 헤더 종 아이콘 점·목록(제목·본문·상대 시각·안 읽음 표시), 열면 보이는 항목 읽음 처리, 아래로 스크롤하면 이어서 불러옴' },
  { id: 'notifications-empty', group: '계정·공통', title: '알림 · 없음', path: '/', fault: 'notifications-empty', steps: [click('알림')], note: '알림 0개: 점 없음·빈 상태 문구' },
  { id: 'notifications-error', group: '계정·공통', title: '알림 · 불러오기 실패', path: '/', fault: 'notifications-error', steps: [click('알림')], note: '43 실패: 오류 안내·다시 시도' },
  { id: 'not-found', group: '계정·공통', title: '없는 주소 · 404 화면', path: '/review-not-found', note: '헤더 없이 가운데: 깨진 캡슐 「404」 3D 장면(랜딩과 같음: 두 쪽으로 깨진 캡슐·껍질 파편, 동작 줄이기·저사양·WebGL2 없음은 같은 프레임의 정지 이미지)·「이 페이지를 찾을 수 없어요」·보조 문구·「홈으로」 하나. 탭 제목 「CAPSULE · 페이지를 찾을 수 없어요」' },
  { id: 'not-found-guest', group: '계정·공통', title: '없는 주소 · 404 화면(로그아웃)', path: '/review-not-found', guest: true, note: '로그인으로 보내지 않고 같은 404 화면: 버튼은 「로그인」과 「서비스 소개」(랜딩)' },
  { id: 'mate-not-found', group: '계정·공통', title: '없는 메이트 · 404 화면', path: '/mates/review-missing', note: '/home에 없는 메이트(/mates/:id·/connect/:id)도 없는 주소와 같은 404 화면(헤더·푸터 없음, 주소 유지). 로그아웃 상태는 로그인으로' },
  { id: 'record-not-found', group: '계정·공통', title: '없는 연결 기록 · 404 화면', path: '/connections/999999', note: '이 계정에 없는 연결 기록(서버 404)도 같은 404 화면. 진행 중인 연결의 기록 주소는 전처럼 연결 화면으로' },
  { id: 'pip-preview', group: '메이트·연결', title: '연결 · 미니 모드 창 미리보기', path: '/', pipPreview: true, note: '실제 ConnectionPip을 미니 모드 창 크기(기본 360×554) 상자에 상태별로: 기본·말하는 중·듣는 중·긴 대사(말하는 동안 따라 내려감)·첫 사용 안내·다시 보내기·답장 기다리는 중·대기(채팅 있음)·긴 답장 펼침(턱 아래까지, 모델 고정)·채팅 입력 포커스·정지 그림과 배경 없음. 2026-12-03부터 무대가 창 전체를 채우고 머리·대사·도크·채팅은 그라데이션 위에 겹치며, 메이트는 창 크기에 맞춰 얼굴(눈·입)이 UI 사이에 오게 놓여요. ?pipSize=300x460처럼 크기, ?pipState=listening처럼 한 상태만. 메이트는 정지 그림' },
  { id: 'component-showcase', group: '공용 컴포넌트', title: '공용 컴포넌트 · 확인 창·알림', path: '/', showcase: true, note: '실제 공용 Dialog(톤 없음·danger·info·credit·celebrate)와 NotificationStack(성공·안내·주의·오류)을 한 화면에서. 버튼으로 창을 열고, ?dialog=plain|danger|info|credit|celebrate로 처음부터 연 상태로 공유. 2026-11-28 모달 시안(dialog-design-*)·토스트 후보를 대신함' },
  { id: 'mobile-notice', group: '계정·공통', title: '모바일 접속 안내 (SCR-40) · 초대 링크', path: '/?ref=CAP-7K2Q', defaultWidth: 'mobile', note: '휴대폰 접속 시 안내(시안 M2 「스크롤 소개」 적용, 2026-11-27). 초대 링크로 들어온 상태: 첫 화면 버튼 위 초대 카드 「초대 코드 CAP-7K2Q가 저장됐어요 · PC에서 가입하고 첫 연결을 마치면 둘 다 1,000 크레딧」. 내려서 첫 화면 버튼이 사라지면 아래 고정 막대(PC로 링크 보내기·복사 아이콘). 기능 카드 아래 「PC에서 이렇게 시작해요」 3단계, 초대 링크라 3단계에 「초대 코드는 자동으로 들어가요」' },
  { id: 'mobile-notice-plain', group: '계정·공통', title: '모바일 접속 안내 (SCR-40)', path: '/', defaultWidth: 'mobile', note: '휴대폰 접속 시 안내: 조는 채린 장면·헤드라인·소개·「PC로 링크 보내기」·「링크 복사」, 「캡슐 둘러보기」로 기능 카드 3장·「PC에서 이렇게 시작해요」 3단계(초대 문구 없음)·약관(모달)·AI 고지. 스크롤하면 아래 고정 막대. 공유 기능이 없는 브라우저는 「링크 복사」만' },
  { id: 'mobile-notice-inviter', group: '계정·공통', title: '모바일 접속 안내 (SCR-40) · 초대한 사람 이름', path: '/?ref=CAP-7K2Q&inviter=민수', defaultWidth: 'mobile', note: '초대한 사람 이름을 아는 초대 링크: 「민수님의 초대 코드가 저장됐어요」와 코드 한 줄. 3단계에 「초대 코드는 자동으로 들어가요」' },
]

// Saved review links of retired scenarios open the current screen instead.
const restoredReviewIds: Readonly<Record<string, string>> = {
  'draft-records': 'records',
  'draft-records-empty': 'records-empty',
  'draft-characters': 'my-mates',
  'draft-credits': 'credits',
  'draft-charge': 'credits',
  'draft-charge-receipt': 'credits',
  'login-alt-illustration': 'login',
  'login-alt-portrait': 'login',
  'mate-reset': 'mate-reset-confirm',
  'mate-reset-partial': 'mate-reset-error',
  // 2026-11-26: the 세계관 strip left 메이트 상세 (its owner places it to the Figma frame).
  'mate-detail-worlds': 'mate-detail',
  'mate-detail-worlds-unmet': 'mate-detail',
  // 2026-11-27: mobile access drafts M1 / M2 retired; M2 is the real screen now (src/features/mobile-gate).
  'mobile-gate-m1': 'mobile-notice-plain',
  'mobile-gate-m1-invite': 'mobile-notice',
  'mobile-gate-m2': 'mobile-notice-plain',
  'mobile-gate-m2-invite': 'mobile-notice',
  // 2026-11-28: three home states had no branch of their own (the home has no Live2D / WebGL background any more).
  'home-return': 'home-first',
  'home-live2d-fallback': 'home-first',
  'home-lowpower': 'home-first',
  // 2026-11-28: the applied design drafts are gone (call C1 · chat panel P1–P3 · modal B2 · toast T1 are the real screens).
  'call-ui-c1': 'connection-active',
  'call-ui-c2': 'connection-active',
  'call-ui-c3': 'connection-active',
  'chat-panel-p1': 'connection-active',
  'chat-panel-p2': 'connection-chat-empty',
  'chat-panel-p3': 'connection-active',
  'dialog-design-a': 'component-showcase',
  'dialog-design-b': 'component-showcase',
  'dialog-design-b2': 'component-showcase',
  'dialog-design-b3': 'component-showcase',
  'dialog-design-c': 'component-showcase',
  'dialog-design-toast': 'component-showcase',
}

const reviewGroupOrder = [
  '로그인·가입',
  '비밀번호·카카오',
  '온보딩·홈',
  '메이트·연결',
  '내 메이트',
  '내 기록',
  '크레딧·초대',
  '계정·공통',
  '공용 컴포넌트',
] as const

export const reviewGroups = [...new Set(reviewScenarios.map(scenario => scenario.group))].sort((a, b) => {
  const ai = reviewGroupOrder.indexOf(a as (typeof reviewGroupOrder)[number])
  const bi = reviewGroupOrder.indexOf(b as (typeof reviewGroupOrder)[number])
  return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi)
})
export function findReviewScenario(id: string | null) {
  const currentId = id ? restoredReviewIds[id] ?? id : null
  return reviewScenarios.find(scenario => scenario.id === currentId) ?? reviewScenarios[0]!
}
/**
 * Preview state a workbench link may carry into its preview frame (`/__review?case=…&dialog=danger`): the showcase's open
 * dialog, the slow chat history (`chatDelay`, fixtures.ts) and slow records (`recordsDelay`). Other workbench parameters stay with the workbench.
 */
export const reviewStateParams = ['dialog', 'chatDelay', 'recordsDelay', 'pipSize', 'pipState'] as const

export function reviewPreviewUrl(scenario: ReviewScenario, state?: URLSearchParams) {
  const url = new URL(scenario.path, 'http://review.local')
  url.searchParams.set('__review', scenario.id)
  for (const key of reviewStateParams) {
    const value = state?.get(key)
    if (value) url.searchParams.set(key, value)
  }
  return url.pathname + url.search + url.hash
}
