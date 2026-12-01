import type { CSSProperties } from 'react'
import type { SkeletonScreen } from '@/shared/lib/loading-screen'
import { AppFrame } from '@/app/layouts/AppFrame'
import { AppNavigation } from '@/app/components/AppNavigation'
import { SiteHeader } from '@/app/components/SiteHeader'
import { SiteFooter } from '@/app/components/SiteFooter'
import { HeaderAccountPreview } from '@/app/components/HeaderAccount'
import { useBackend } from '@/features/backend/backend-context'
import { useDemo } from '@/features/demo/demo-context'
import { availableMates } from '@/features/mates/catalog'
import { HOME_COPY } from '@/features/home/home-copy'
import { MateWorldStrip } from '@/features/mates/components/MateWorldStrip'
import { resolveMateFeatures } from '@/features/mates/mate-features'
import { CreditsAppWindow } from '@/features/credits/components/CreditsAppWindow'
import { CreditsSkeletonBody, InviteSkeletonBody } from '@/features/credits/components/CreditsSkeleton'
import { MyMatesSkeletonBody } from '@/features/mates/components/MyMatesSkeleton'
import { RecordsSkeletonBody } from '@/features/reports/components/RecordsSkeleton'
import { ConnectionRecordSkeletonBody } from '@/features/reports/components/ConnectionRecordSkeleton'
import { AppPanel } from './AppPanel'
import { Brand } from './Brand'
import { Icon } from './Icon'
import { SkeletonLine, SkeletonText } from './SkeletonLine'
import '@/features/auth/login-backgrounds/desktop/desktop.css'
import '@/features/home/home.css'
import '@/features/mates/mates.css'
import '@/features/mates/mate-detail.css'
import '@/features/mates/connections.css'
import '@/pages/onboarding.css'
import '@/features/profile/components/avatar-dial.css'
import './page-skeleton.css'

/**
 * The loading screen of each app route (RouteLoading: while start-up reads the account, and while a route's code
 * loads). Every screen is drawn on the real screen's own containers and classes (header, page grid, blocks), so the
 * placeholders sit where the content will, and a later redesign of a screen moves its skeleton with it. 내 메이트 ·
 * 내 기록 · 내 크레딧 · 친구 초대 · 연결 기록 share their body with the page's own loading state (one component each), so
 * the route's skeleton and the page's skeleton are the same picture.
 */
const labels: Record<SkeletonScreen, string> = {
  home: '홈 화면을 불러오고 있어요.',
  'my-mates': '내 메이트를 불러오고 있어요.',
  records: '함께한 기록을 불러오고 있어요.',
  credits: '크레딧 정보를 불러오고 있어요.',
  invite: '초대 정보를 불러오고 있어요.',
  onboarding: '프로필 선택 화면을 불러오고 있어요.',
  mate: '메이트를 불러오고 있어요.',
  connection: '연결 화면을 불러오고 있어요.',
  'connection-record': '연결 기록을 불러오고 있어요.',
}

/**
 * The header's right side (HeaderAccount). Signed in with the account in memory (moving between screens), the real chip,
 * bell and avatar with their current values (HeaderAccountPreview), so they stay put while the next screen's code
 * loads. Only at start-up, before the account is read, placeholders: the credit chip with its coin, the bell, the
 * avatar, built on their own classes and the header's spacing, so their size and place follow the header's.
 */
function Account() {
  const { status } = useBackend()
  const { state } = useDemo()
  if (status === 'ready' && state.profile.loggedIn) return <HeaderAccountPreview />
  return (
    <div className="header-account ml-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
      <span className="credit-chip">
        <span className="credit-coin inline-flex"><Icon name="coin" size={17} /></span>
        <SkeletonLine className="h-5 w-10" />
      </span>
      <span className="notification-bell"><span className="notification-bell-button"><SkeletonLine className="size-5 rounded-full" /></span></span>
      <span className="header-avatar-btn flex items-center justify-center rounded-full"><SkeletonLine className="size-7 rounded-full" /></span>
    </div>
  )
}

/** 메이트 상세 · 연결 기록: the same header as the app screens (the main menu, none of it current). */
function DetailHeader() {
  return <SiteHeader sticky navigation={<AppNavigation />} account={<Account />} />
}

function Home() {
  return (
    <AppFrame navigation={<AppNavigation />} account={<Account />}>
      <section className="home-hero">
        <div className="home-hero-figure"><div className="page-skeleton-path"><SkeletonLine /></div></div>
        <div className="home-hero-inner">
          <div className="home-hero-copy">
            <div className="home-hero-title page-skeleton-title">
              <span><SkeletonLine className="w-[5.6em]" /></span>
              <span><SkeletonLine className="w-[4em]" /></span>
            </div>
            {/* HomeHero's own rows while attendance is read: the line's text is there (hidden) for its height, the bar over it. */}
            <p className="home-hero-sub">
              <span>{HOME_COPY.heroSub}</span>
              <span className="home-hero-sub-pending" data-active aria-hidden="true"><span className="skeleton-line" /></span>
            </p>
            <SkeletonLine className="home-hero-cta home-hero-cta-pending min-h-16" />
          </div>
        </div>
      </section>
      <section className="home-mates">
        <div className="home-section-heading"><SkeletonLine className="h-7 w-56" /></div>
        <div className="home-mate-grid">
          <SkeletonLine className="page-skeleton-mate-card" />
          <SkeletonLine className="page-skeleton-mate-card" />
          {/* Like the 「?」 cards, these two give way first when the row is narrower. */}
          <span className="home-mate-slot" data-slot="2"><SkeletonLine className="page-skeleton-mate-card" /></span>
          <span className="home-mate-slot" data-slot="3"><SkeletonLine className="page-skeleton-mate-card" /></span>
        </div>
      </section>
    </AppFrame>
  )
}

function MyMates() {
  return (
    <AppFrame navigation={<AppNavigation />} account={<Account />}>
      <AppPanel title="내 메이트" hideTitle className="my-mates-window" bodyClassName="my-mates-window-body"><MyMatesSkeletonBody /></AppPanel>
    </AppFrame>
  )
}

function Records() {
  return (
    <AppFrame navigation={<AppNavigation />} account={<Account />}>
      <AppPanel title="함께한 기록" hideTitle className="records-window" bodyClassName="records-window-body"><RecordsSkeletonBody /></AppPanel>
    </AppFrame>
  )
}

function Credits({ invite }: { invite: boolean }) {
  return (
    <AppFrame navigation={<AppNavigation />} account={<Account />}>
      <CreditsAppWindow page={invite ? 'invite' : 'credits'} dashboard>{invite ? <InviteSkeletonBody /> : <CreditsSkeletonBody />}</CreditsAppWindow>
    </AppFrame>
  )
}

/**
 * Step 1 of onboarding on the page's own classes: the avatar arc (the real `.avatar-arc` with its five stills placed by
 * the same `--arc` offsets) and the stage with the name and greeting rows on the left, the form panel on the right (the
 * title, the nickname field, the button; the step meter only some sign-ups have is left out), so the panel and the caption have the real rows' heights.
 */
function Onboarding() {
  return (
    <div className="auth-panel-layout" data-app-header>
      <SiteHeader sticky variant="logo-only" />
      <section className="app-panel auth-panel-content">
        <div className="onboarding">
          <div className="onboarding-step-one">
            <div className="avatar-picker" data-layout="arc" data-size="large">
              <div className="avatar-arc">
                <span className="avatar-arc-line" />
                {[-2, -1, 0, 1, 2].map(arc => (
                  <span key={arc} className="avatar-arc-option" style={{ '--arc': arc } as CSSProperties}><span className="skeleton-line avatar-arc-thumb" /></span>
                ))}
              </div>
              <div className="avatar-picker-main">
                <div className="avatar-picker-stage"><SkeletonLine className="page-skeleton-avatar" /></div>
                <div className="avatar-picker-caption">
                  <p className="avatar-picker-name"><SkeletonText className="w-36" /></p>
                  <p className="avatar-picker-greeting"><SkeletonText className="w-64" /></p>
                </div>
              </div>
            </div>
            <div className="onboarding-panel">
              <div className="onboarding-panel-clip">
                <div className="onboarding-panel-inner">
                  <div className="onboarding-panel-body">
                    <h1 className="onboarding-title type-page-title"><SkeletonText raised className="w-48" /></h1>
                    <div className="block"><div className="block"><span className="field-label"><SkeletonText raised className="w-14" /></span><SkeletonLine raised className="onboarding-skeleton-input" /></div></div>
                    <SkeletonLine raised className="onboarding-primary" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}

/**
 * 메이트 상세's 세계관 row is in the skeleton too (its place, so the connect button does not drop when the page replaces
 * this). The skeleton does not know the mate's server answer, so the row is there unless the page would leave it out
 * on its first render: the feature off (`?features=off` in development) or the /home card already says coming soon.
 */
function useMateWorldPlace() {
  const { home } = useBackend()
  const id = /^\/mates\/([^/]+)$/.exec(window.location.pathname)?.[1]
  const world = resolveMateFeatures(import.meta.env.DEV, new URLSearchParams(window.location.search).get('features')).world
  const card = id ? availableMates(home).find((mate) => mate.id === id) : undefined
  return world && !card?.comingSoon
}

function Mate() {
  const worldPlace = useMateWorldPlace()
  return (
    <div className="detail-shell min-h-dvh">
      <DetailHeader />
      <main className="mate-hero page-skeleton-mate">
        <div className="mate-hero-figure"><SkeletonLine className="page-skeleton-portrait" /></div>
        <section className="mate-hero-info page-container">
          <div className="mate-hero-copy">
            {/* The page's own text rows (one line each, a non-breaking space inside the bar), so each row is as tall
                as the real one and what is under them (the 세계관 row, the connect button) starts where it will. */}
            <div className="mate-hero-title">
              <div className="mate-hero-name"><span aria-hidden="true" className="skeleton-line page-skeleton-text w-[2.4em]">{'\u00a0'}</span></div>
              <div className="mate-hero-chips"><div className="mate-hero-chip-slot"><SkeletonLine className="page-skeleton-chip" /></div></div>
            </div>
            <p className="mate-hero-tagline"><span aria-hidden="true" className="skeleton-line page-skeleton-text w-4/5">{'\u00a0'}</span></p>
            <p className="mate-hero-situation"><span aria-hidden="true" className="skeleton-line page-skeleton-text w-3/5">{'\u00a0'}</span></p>
            <p className="mate-hero-description"><span aria-hidden="true" className="skeleton-line page-skeleton-text w-full">{'\u00a0'}</span></p>
            {worldPlace && <MateWorldStrip worlds={null} mateName="" className="mate-hero-world" />}
            <div className="mate-hero-actions"><SkeletonLine className="h-12 w-full" /></div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  )
}

/** The call screen: the titlebar (logo · the mate | the info chips · the timer), the stage and the chat column. */
function Connection() {
  return (
    <main className="connection-page">
      <div className="connection-screen">
        <header className="desktop-window-titlebar mate-window-titlebar-static connection-titlebar">
          <div className="connection-titlebar-left">
            <span className="connection-titlebar-brand"><Brand /></span>
            <span className="connection-titlebar-divider" aria-hidden="true" />
            <SkeletonLine className="h-5 w-32" />
          </div>
          <div className="connection-titlebar-right">
            <SkeletonLine className="size-8 rounded-full" />
            <SkeletonLine className="h-8 w-[117px] rounded-full" />
            <SkeletonLine className="h-8 w-[194px] rounded-full" />
            <SkeletonLine className="h-8 w-[103px] rounded-full" />
            <SkeletonLine className="h-8 w-[97px]" />
          </div>
        </header>
        <div className="connection-content" data-chat>
          <div className="connection-stage-wrap">
            <SkeletonLine className="page-skeleton-stage" />
            <SkeletonLine raised className="page-skeleton-dock" />
          </div>
          <div className="page-skeleton-chat">
            <div className="flex items-center gap-3">
              <SkeletonLine raised className="size-10 rounded-full" />
              <div className="grid gap-2"><SkeletonLine raised className="h-4 w-16" /><SkeletonLine raised className="h-3.5 w-24" /></div>
            </div>
            <SkeletonLine raised className="mt-auto h-12 w-full rounded-full" />
          </div>
        </div>
      </div>
    </main>
  )
}

function Record() {
  // Right after hanging up the record screen has no site header (ConnectionRecordPage `bare`); the router keeps the
  // navigation's state in history.state.usr.
  const bare = Boolean((window.history.state as { usr?: { hangup?: boolean } } | null)?.usr?.hangup)
  return (
    <div className="detail-shell min-h-dvh">
      {!bare && <DetailHeader />}
      <main className="connection-record-page" data-bare={bare || undefined}><ConnectionRecordSkeletonBody bare={bare} /></main>
      <SiteFooter />
    </div>
  )
}

function Content({ screen }: { screen: SkeletonScreen }) {
  switch (screen) {
    case 'home': return <Home />
    case 'my-mates': return <MyMates />
    case 'records': return <Records />
    case 'credits': return <Credits invite={false} />
    case 'invite': return <Credits invite />
    case 'onboarding': return <Onboarding />
    case 'mate': return <Mate />
    case 'connection': return <Connection />
    case 'connection-record': return <Record />
  }
}

export function PageSkeleton({
  screen,
  label = labels[screen],
}: {
  screen: SkeletonScreen
  label?: string
}) {
  return (
    <div role="status" aria-busy="true" data-loading-screen={screen} className="page-skeleton">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" inert>
        <Content screen={screen} />
      </div>
    </div>
  )
}
