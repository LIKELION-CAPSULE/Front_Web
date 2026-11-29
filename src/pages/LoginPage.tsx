import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router'
import { useBackend } from '@/features/backend/backend-context'
import { api, ApiError } from '@/shared/api/client'
import type { EmailRequest, ExpiresResponse, LoginRequest, LoginResponse } from '@/shared/api/types'
import { authNotice } from '@/features/auth/auth-notices'
import { rememberLoginProvider } from '@/features/auth/auth-storage'
import { startKakaoLogin } from '@/features/auth/kakao-start'
import { kakaoConsentScreen } from '@/features/auth/kakao-consent-mode'
import { NotificationStack } from '@/shared/ui/NotificationStack'
import { enqueueNotification, type NotificationContent, type NotificationItem } from '@/shared/ui/notification-queue'
import { postAuthDestination } from '@/features/auth/post-auth'
import { Button } from '@/shared/ui/Button'
import { Icon } from '@/shared/ui/Icon'
import { EmailAuthForm, type EmailAuthMode } from '@/features/auth/components/EmailAuthForm'
import { EmailVerificationForm } from '@/features/auth/components/EmailVerificationForm'
import { PasswordRecoveryForm } from '@/features/auth/components/PasswordRecoveryForm'
import { BetaWaitlistForm } from '@/features/auth/components/BetaWaitlistForm'
import type { LegalDocumentId } from '@/features/auth/data/legal-documents'
import { legalTermsReady } from '@/features/auth/legal-terms-ready'
import { consentSubject, consentTerms } from '@/features/auth/consent-terms'
import { birthDateError } from '@/features/auth/birth-date'
import { clearStoredReferralCode } from '@/features/auth/referral-code'
import DesktopBrand from '@/features/auth/login-backgrounds/desktop/DesktopBrand'
import { useDesktopShell } from '@/features/auth/login-backgrounds/desktop/desktop-shell-context'

/** Text links in the login form: one neutral tone; only 회원가입 keeps the accent color. Focus uses the global ring. */
const neutralLinkClass = 'inline-flex min-h-11 items-center text-muted underline underline-offset-4 transition-colors hover:text-ink'
const signupLinkClass = 'inline-flex min-h-11 items-center text-text-accent underline underline-offset-4'
/** The service's own pages (what CAPSULE is): the landing site. The app links to it once, quietly, from the first screen. */
const LANDING_URL = 'https://landing.capsule.ai.kr'
/** The welcome notice's terms before `GET /terms` answers. */
const FALLBACK_NOTICE_TERMS = [
  { code: 'SERVICE', document: 'terms', name: '이용약관' },
  { code: 'PRIVACY', document: 'privacy', name: '개인정보 처리방침' },
] as const

function loginWindowTitle(
  view: 'welcome' | 'login' | 'signup' | 'forgot-password' | 'waitlist',
  verifying: boolean,
): string {
  if (verifying) return 'CAPSULE — 이메일 인증'
  if (view === 'waitlist') return 'CAPSULE — 출시 알림'
  if (view === 'login') return 'CAPSULE — 로그인'
  if (view === 'signup') return 'CAPSULE — 회원가입'
  if (view === 'forgot-password') return 'CAPSULE — 비밀번호 찾기'
  return 'CAPSULE — 시작하기'
}

export default function LoginPage() {
  const backend = useBackend()
  const desktopShell = useDesktopShell()
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [params] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const [legal, setLegal] = useState<LegalDocumentId | null>(null)
  /** KAKAO_SIGNUP_CONSENT_SCREEN (the local mock and UI review show the consent path). Fixed for the page's life. */
  const [consentScreen] = useState(kakaoConsentScreen)
  const [signupDraft, setSignupDraft] = useState<{
    email: string
    password: string
    nickname: string
    birthDate: string
    referralCode?: string
    /** The terms the person checked on the sign-up form (all required ones, maybe optional ones). */
    agreedTermVersionIds: number[]
    expiresAt: number
  } | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  const mode = params.get('mode')
  const view = params.has('token')
    ? 'forgot-password'
    : mode === 'login' || mode === 'signup' || mode === 'forgot-password' || mode === 'waitlist'
      ? mode
      : 'welcome'
  const verifying = view === 'signup' && signupDraft !== null
  // Signing in again: back to `next`; a new account goes through onboarding, which applies the new-account rule.
  const next = postAuthDestination({ next: params.get('next'), newAccount: false })
  const noticeCode = params.get('notice')
  const hasErrorNotification = notifications.some((item) => item.tone === 'error')

  const closeLegal = useCallback(() => setLegal(null), [])
  const handleReferralValid = useCallback(() => {
    desktopShell?.triggerReaction('referralValid', { revertAfterMs: 4600 })
  }, [desktopShell])

  // Sync window title, legal document, and error state to the login layout (LoginVariantLayout provides the shell)
  useEffect(() => {
    if (!desktopShell) return
    desktopShell.setWindowConfig({
      windowKey: 'login',
      windowTitle: loginWindowTitle(view, verifying),
      windowWidth: 460,
      mode: 'login',
      legalDocument: legal,
      onCloseLegal: closeLegal,
      hasErrorNotification,
      scrollResetKey: `${view}:${verifying}`,
    })
  }, [desktopShell, view, verifying, legal, closeLegal, hasErrorNotification])

  const showNotification = useCallback((content: NotificationContent) => {
    const item = { ...content, id: crypto.randomUUID() }
    setNotifications((current) => enqueueNotification(current, item))
  }, [])
  const dismissNotification = useCallback(
    (id: string) => setNotifications((current) => current.filter((item) => item.id !== id)),
    [],
  )
  useEffect(() => {
    document.title = `CAPSULE · ${verifying ? '이메일 인증' : view === 'login' ? '로그인' : view === 'signup' ? '회원가입' : view === 'forgot-password' ? '비밀번호 찾기' : view === 'waitlist' ? '출시 알림' : '나만의 AI 메이트'}`
    panel.current
      ?.querySelector<HTMLElement>(verifying ? 'input[autocomplete="one-time-code"]' : 'h1')
      ?.focus({ preventScroll: true })
  }, [view, verifying])
  useEffect(() => {
    if (!noticeCode || params.has('token')) return
    const notice = authNotice(noticeCode)
    const search = new URLSearchParams(params)
    search.delete('notice')
    // Mount the destination first so its result can enter and be announced separately.
    const frame = requestAnimationFrame(() => {
      if (notice) showNotification(notice)
      navigate(
        { pathname: location.pathname, search: search.size ? `?${search}` : '', hash: location.hash },
        { replace: true, state: location.state },
      )
    })
    return () => cancelAnimationFrame(frame)
  }, [noticeCode, params, location.pathname, location.hash, location.state, navigate, showNotification])
  function authPath(target?: EmailAuthMode | 'forgot-password' | 'waitlist') {
    const search = new URLSearchParams(params)
    if (target !== 'forgot-password') search.delete('token')
    if (target) search.set('mode', target)
    else search.delete('mode')
    return `/login${search.size ? `?${search}` : ''}`
  }
  async function complete(result: LoginResponse, registeredReferral = false) {
    const me = await backend.authenticate(result)
    setSignupDraft(null)
    if (registeredReferral) clearStoredReferralCode()
    rememberLoginProvider('EMAIL')
    window.dispatchEvent(
      new CustomEvent('capsule-desktop:login-success', {
        detail: { onboardingRequired: Boolean(me.onboardingRequired) },
      }),
    )
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!reduced) await new Promise((resolve) => setTimeout(resolve, me.onboardingRequired ? 450 : 750))
    navigate(
      me.onboardingRequired ? `/onboarding?next=${encodeURIComponent(next)}` : next,
      { replace: true },
    )
  }
  // The welcome notice (without the consent screen): every required term of `GET /terms`, else the two known ones.
  const requiredTerms = consentTerms(backend.terms).filter((term) => term.required)
  const noticeTerms = requiredTerms.length > 0 ? requiredTerms : FALLBACK_NOTICE_TERMS
  function kakao() {
    const showError = (text: string) => showNotification({ tone: 'error', title: '카카오 로그인 오류', text })
    // Without the consent screen the notice below is the new user's only view of the terms (the server signs them up on
    // the callback), so Kakao start still needs readable terms, as before. With it, the consent screen checks instead.
    if (!consentScreen && !legalTermsReady(backend.terms)) {
      showError('약관 정보를 불러오지 못했어요. 페이지를 새로고침해 다시 시도해 주세요.')
      return
    }
    const error = startKakaoLogin(next)
    if (error) showError(error)
  }
  if (params.has('token')) return <Navigate to={`/password/reset?${params}`} replace />

  const formContent = (
    <div key={view} ref={panel} className="my-auto w-full shrink-0">
      {view === 'welcome' && (
        <Link to={authPath()} className="block w-fit" aria-label="CAPSULE 시작 화면" onClick={() => setSignupDraft(null)}>
          <DesktopBrand />
        </Link>
      )}
      {verifying && (
        <EmailVerificationForm
          email={signupDraft.email}
          onBack={() => setSignupDraft(null)}
          expiresAt={signupDraft.expiresAt}
          onVerified={async (verificationToken) => {
            const error = birthDateError(signupDraft.birthDate)
            if (error) throw new Error(error)
            if (!legalTermsReady(backend.terms))
              throw new Error('약관 정보를 불러오지 못했어요. 페이지를 새로고침해 다시 시도해 주세요.')
            // Every required term of the current `GET /terms` must be among the checked ones (else 400 TERMS_REQUIRED).
            const requiredIds = consentTerms(backend.terms).filter((term) => term.required).map((term) => term.termVersionId)
            if (!requiredIds.every((id) => signupDraft.agreedTermVersionIds.includes(id)))
              throw new Error('약관이 바뀌었어요. 가입 정보 수정으로 돌아가 약관에 다시 동의해 주세요.')
            if (!backend.betaSignup) throw new Error('요청을 처리하지 못했어요.')
            let result: LoginResponse
            try {
              result = await backend.betaSignup({
              verificationToken,
              password: signupDraft.password,
              nickname: signupDraft.nickname,
              birthDate: signupDraft.birthDate,
              agreedTermVersionIds: [...signupDraft.agreedTermVersionIds],
              ...(signupDraft.referralCode ? { referralCode: signupDraft.referralCode } : {}),
              })
            } catch (reason) {
              // The beta is full (4 → 403 BETA_FULL): the launch notice sign-up instead, with this email filled in.
              if (reason instanceof ApiError && reason.code === 'BETA_FULL') {
                const email = signupDraft.email
                setSignupDraft(null)
                navigate(authPath('waitlist'), { state: { waitlistEmail: email } })
                return
              }
              throw reason
            }
            await complete(result, Boolean(signupDraft.referralCode))
          }}
        />
      )}
      <div hidden={verifying}>
        {view === 'waitlist' ? (
          <BetaWaitlistForm
            defaultEmail={typeof (location.state as { waitlistEmail?: unknown } | null)?.waitlistEmail === 'string' ? (location.state as { waitlistEmail: string }).waitlistEmail : ''}
            onBack={() => navigate(authPath('login'), { replace: true })}
          />
        ) : view === 'welcome' ? (
          <>
            <h1 tabIndex={-1} className="mt-6 focus:outline-none type-page-title">
              나만의 메이트가
              <br />
              기다리고 있어요
            </h1>
            <p className="mt-4 text-subtle">노트북 앞의 시간을 함께 보내요.</p>
            <div className="mt-7 flex flex-col items-center gap-3">
              <span id="kakao-signup-note" className="kakao-signup-note">
                5초 만에 빠른 회원가입
              </span>
              <Button
                onClick={kakao}
                className="kakao-button w-full text-[#241f14]"
                aria-describedby="kakao-signup-note"
              >
                <Icon name="chat" size={18} fill="currentColor" /> 카카오로 시작
              </Button>
            </div>
            {/* Rollback path only (KAKAO_SIGNUP_CONSENT_SCREEN false; the backend runs a′ since 2026-11-29): without the
                consent screen Kakao signs a new user up on the callback, so
                this notice is where they see the terms. With the consent screen it goes away. */}
            {!consentScreen && (
              <p className="mt-3 text-center text-caption leading-6 text-subtle">
                시작하면{' '}
                {noticeTerms.map((term, index) => (
                  <Fragment key={term.code}>
                    {index > 0 && ', '}
                    <button
                      type="button"
                      aria-label={term.name}
                      onClick={() => setLegal(term.document)}
                      className="rounded-sm text-muted transition-colors hover:text-ink"
                    >
                      [{consentSubject(term.name)}]
                    </button>
                  </Fragment>
                ))}
                에 동의해요.
              </p>
            )}
            <div className="mt-9 flex items-center gap-3 text-caption text-subtle">
              <span className="h-px flex-1 bg-divider" />
              또는
              <span className="h-px flex-1 bg-divider" />
            </div>
            <nav
              aria-label="이메일 계정 메뉴"
              className="mt-5 flex items-center justify-center gap-4 text-body-compact"
            >
              <Link to={authPath('login')} className={neutralLinkClass}>
                로그인
              </Link>
              <span aria-hidden="true" className="text-divider">
                |
              </span>
              <Link to={authPath('signup')} className={signupLinkClass}>
                회원가입
              </Link>
            </nav>
            {/* The quietest place on the first screen: one small subtle line under the email links. */}
            <p className="mt-6 text-center">
              <a
                href={LANDING_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center text-caption text-subtle underline-offset-4 transition-colors hover:text-muted hover:underline"
              >
                서비스 소개<span className="sr-only"> (새 탭)</span>
              </a>
            </p>
          </>
        ) : (
          <>
            <Link
              to={authPath(view === 'forgot-password' ? 'login' : undefined)}
              className="flex min-h-11 w-fit items-center gap-2 text-body-compact text-muted transition-colors hover:text-ink"
            >
              <Icon name="arrow" size={15} className="rotate-180" />
              {view === 'forgot-password' ? '로그인' : '처음으로'}
            </Link>
            <h1 tabIndex={-1} className="mt-6 focus:outline-none type-page-title">
              {view === 'signup' ? '회원가입' : view === 'forgot-password' ? '비밀번호 찾기' : '로그인'}
            </h1>
            {view === 'forgot-password' ? (
              <PasswordRecoveryForm />
            ) : (
              <>
                <EmailAuthForm
                  mode={view}
                  onReferralValid={handleReferralValid}
                  onSubmit={async (input) => {
                    if (view === 'signup') {
                      // Never discard a required birth date and create an account through the old contract.
                      if (!backend.betaSignup) throw new Error('요청을 처리하지 못했어요.')
                      const result = await api.request<ExpiresResponse>('/auth/email/verification', {
                        method: 'POST',
                        auth: false,
                        body: { email: input.email } satisfies EmailRequest,
                      })
                      if (!result.expiresInSeconds)
                        throw new Error('인증 유효 시간을 확인하지 못했어요.')
                      setSignupDraft({
                        ...input,
                        expiresAt: Date.now() + result.expiresInSeconds * 1000,
                      })
                    } else {
                      await complete(
                        await api.request<LoginResponse>('/auth/email/login', {
                          method: 'POST',
                          auth: false,
                          body: { email: input.email, password: input.password } satisfies LoginRequest,
                        }),
                      )
                    }
                  }}
                  onOpenDocument={setLegal}
                />
                {view === 'login' ? (
                  <nav
                    aria-label="계정 메뉴"
                    className="mt-7 flex items-center justify-center gap-4 text-body-compact text-muted"
                  >
                    <Link
                      to={authPath('forgot-password')}
                      className={neutralLinkClass}
                    >
                      비밀번호 찾기
                    </Link>
                    <span aria-hidden="true" className="text-divider">
                      |
                    </span>
                    <Link
                      to={authPath('signup')}
                      className={signupLinkClass}
                    >
                      회원가입
                    </Link>
                  </nav>
                ) : (
                  <p className="mt-7 text-center text-body-compact text-muted">
                    이미 계정이 있나요?{' '}
                    <Link to={authPath('login')} className={`ml-1 ${neutralLinkClass}`}>
                      로그인
                    </Link>
                  </p>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  )

  return (
    // The layout (LoginVariantLayout) already provides `<main id="main-content">`; this is only a wrapper inside it.
    <>
      {formContent}
      <NotificationStack items={notifications} onDismiss={dismissNotification} />
    </>
  )
}
