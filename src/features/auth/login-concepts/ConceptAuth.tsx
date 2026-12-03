import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useWindupString } from 'windups'
import { Button } from '@/shared/ui/Button'
import { NotificationStack } from '@/shared/ui/NotificationStack'
import { enqueueNotification, type NotificationItem } from '@/shared/ui/notification-queue'
import { KakaoSymbol } from '@/features/auth/components/KakaoSymbol'
import { capsuleLogo } from '@/shared/design/brand-logo'
import { speechPace } from '@/features/session/speech-pace'
import { cn } from '@/shared/lib/cn'
import { ConceptDemoContext, useConceptDemo } from './concept-demo'

/** How long the 「시안」 toast stays (the shared stack has no timer of its own). */
const TOAST_MS = 2400

export function ConceptDemoProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<NotificationItem[]>([])
  const timers = useRef(new Map<string, number>())
  const dismiss = useCallback((id: string) => {
    window.clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    setItems((current) => current.filter((item) => item.id !== id))
  }, [])
  const notify = useCallback((action: string) => {
    const id = crypto.randomUUID()
    setItems((current) => enqueueNotification(current, { id, tone: 'info', title: '시안', text: `「${action}」은 시안이라 실제로 동작하지 않아요.` }))
    timers.current.set(id, window.setTimeout(() => dismiss(id), TOAST_MS))
  }, [dismiss])
  useEffect(() => {
    const pending = timers.current
    return () => pending.forEach((timer) => window.clearTimeout(timer))
  }, [])
  return (
    <ConceptDemoContext value={notify}>
      {children}
      <NotificationStack items={items} onDismiss={dismiss} />
    </ConceptDemoContext>
  )
}

/**
 * Kakao's official login button (index.css `.kakao-button` values: #FEE500, black 85 %, the official symbol and
 * 「카카오 로그인」). Its own class: the local mock catches every `button.kakao-button` click and runs a mock Kakao sign-in
 * (local-demo/bootstrap.tsx), which would leave the concept page.
 */
export function ConceptKakaoButton({ className, size = 'lg' }: { className?: string; size?: 'md' | 'lg' }) {
  const demo = useConceptDemo()
  return (
    <Button size={size} onClick={() => demo('카카오 로그인')} className={cn('lc-kakao', className)}>
      <KakaoSymbol /> 카카오 로그인
    </Button>
  )
}

/** The email account paths (이메일 로그인 · 회원가입), as on the current welcome screen. */
export function ConceptEmailLinks({ className, loginLabel = '이메일 로그인' }: { className?: string; loginLabel?: string }) {
  const demo = useConceptDemo()
  return (
    <nav aria-label="이메일 계정 메뉴" className={cn('lc-email-links', className)}>
      <button type="button" className="lc-link" onClick={() => demo(loginLabel)}>{loginLabel}</button>
      <span aria-hidden="true" className="lc-link-sep">|</span>
      <button type="button" className="lc-link lc-link--accent" onClick={() => demo('회원가입')}>회원가입</button>
    </nav>
  )
}

export function ConceptLogo({ className, white = false }: { className?: string; white?: boolean }) {
  return <img src={white ? capsuleLogo.horizontal.white : capsuleLogo.horizontal.color} alt="CAPSULE" className={cn('lc-logo', className)} draggable={false} />
}

export function AiBadge({ className }: { className?: string }) {
  return <span className={cn('lc-ai-badge', className)}>AI 캐릭터</span>
}

/** The current welcome panel's content (LoginPage `welcome`), for the concepts that keep the split layout. */
export function ConceptAuthCard({ title, lead, children }: { title: ReactNode; lead: ReactNode; children?: ReactNode }) {
  return (
    <section className="lc-auth-card" aria-label="로그인">
      {children}
      <ConceptLogo className="lc-auth-card-logo" />
      <h1 tabIndex={-1} className="lc-auth-card-title type-page-title focus:outline-none">{title}</h1>
      <p className="lc-auth-card-lead text-subtle">{lead}</p>
      <div className="lc-auth-card-kakao">
        <span className="kakao-signup-note">5초 만에 빠른 회원가입</span>
        <ConceptKakaoButton className="w-full" />
      </div>
      <div className="lc-auth-card-or text-caption text-subtle" aria-hidden="true">
        <span />또는<span />
      </div>
      <ConceptEmailLinks loginLabel="로그인" />
    </section>
  )
}

/** A line typed out at the speech pace (the whole line reserves the box's size first). */
export function TypedLine({ text, reducedMotion }: { text: string; reducedMotion: boolean }) {
  const [typed] = useWindupString(text, { pace: speechPace, skipped: reducedMotion })
  return (
    <>
      <span className="sr-only">{text}</span>
      <span className="lc-typed" aria-hidden="true">
        <span className="lc-typed-measure">{text}</span>
        <span className="lc-typed-text">{typed}</span>
      </span>
    </>
  )
}

/** Two avatar buttons to change the mate (concepts b and c). */
export function MateSwitch({ mates, current, onChange, className }: {
  mates: readonly { id: string; name: string; avatar: string }[]
  current: string
  onChange: (id: string) => void
  className?: string
}) {
  return (
    <div role="group" aria-label="메이트 바꾸기" className={cn('lc-mate-switch', className)}>
      {mates.map((mate) => (
        <button
          key={mate.id}
          type="button"
          className="lc-mate-switch-item"
          aria-pressed={mate.id === current}
          onClick={() => onChange(mate.id)}
        >
          <img src={mate.avatar} alt="" draggable={false} />
          <span>{mate.name}</span>
        </button>
      ))}
    </div>
  )
}
