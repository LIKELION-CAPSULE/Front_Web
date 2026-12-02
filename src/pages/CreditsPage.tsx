import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { CreditsAppWindow } from '@/features/credits/components/CreditsAppWindow'
import { WalletIcon } from '@/features/credits/components/CreditArt'
import { CreditBankbook } from '@/features/credits/components/CreditBankbook'
import { useBankbookMotion } from '@/features/credits/bankbook/use-bankbook-motion'
import { attendanceExpiryText, attendanceRemainingSeconds, CREDIT_PRICING } from '@/features/credits/credit-utils'
import { CREDIT_FILTERS, type CreditEntry, type CreditKind } from '@/features/credits/credits-data'
import { useCreditActivity, useCreditSummary } from '@/features/credits/use-credits'
import type { CreditTransactionFilter } from '@/shared/api/types'
import { useCreditDisplay } from '@/features/attendance/use-credit-display'
import { useDemo } from '@/features/demo/demo-context'
import { CreditActivitySkeleton, CreditsSkeletonBody } from '@/features/credits/components/CreditsSkeleton'
import { useNow } from '@/features/session/use-now'
import { Button, ButtonLink } from '@/shared/ui/Button'
import { CapsuleEmptyState } from '@/shared/ui/CapsuleEmptyState'
import { Icon, type IconName } from '@/shared/ui/Icon'
import { Tabs } from '@/shared/ui/Tabs'
import { clock, number } from '@/shared/lib/format'

/** Each ledger kind's icon in the activity list. */
const KIND_ICON: Record<CreditKind, IconName> = { attendance: 'calendar', use: 'coin', invite: 'gift', business: 'sparkle', expiration: 'clock', refund: 'coin', other: 'coin' }
/** A use names what it paid for (「메이트 음성 · 채린」); the voice gets its own icon. */
const entryIcon = (entry: CreditEntry): IconName => (entry.kind === 'use' && entry.title.includes('음성') ? 'volume' : KIND_ICON[entry.kind])

const DAY_LABEL = new Intl.DateTimeFormat('ko-KR', { month: 'numeric', day: 'numeric', weekday: 'short' })
/** 「11. 27. (목) 23:59」: when the balance last changed. */
const UPDATED_LABEL = new Intl.DateTimeFormat('ko-KR', { month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const TIME_LABEL = new Intl.DateTimeFormat('ko-KR', { hour: 'numeric', minute: '2-digit' })

/** The list as the timeline draws it: one group per local day, in the server's order (newest first). */
function groupByDay(entries: readonly CreditEntry[]) {
  const days: { key: string; at: number; entries: CreditEntry[] }[] = []
  for (const entry of entries) {
    const key = new Date(entry.at).toDateString()
    const last = days.at(-1)
    if (last?.key === key) last.entries.push(entry)
    else days.push({ key, at: entry.at, entries: [entry] })
  }
  return days
}

/** Days shown before the list scrolls (2026-11-29 user request). */
const DAYS_IN_VIEW = 3

/**
 * The activity list's window: as tall as its first three days (each day is as tall as its changes, so it is measured:
 * the list ends where the fourth day starts), the rest scrolled inside it. `atEnd` drops the bottom fade once the
 * last day is in view. Back to the top when the filter changes.
 */
function useDaysWindow(dayCount: number, resetKey: string) {
  const box = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState<number | null>(null)
  const [atEnd, setAtEnd] = useState(true)

  const update = useCallback(() => {
    const element = box.current
    if (!element) return
    setAtEnd(element.scrollTop + element.clientHeight >= element.scrollHeight - 2)
  }, [])

  useLayoutEffect(() => {
    const element = box.current
    const list = element?.firstElementChild
    if (!element || !list) return
    const measure = () => {
      const next = list.children[DAYS_IN_VIEW] as HTMLElement | undefined
      setHeight(next ? next.offsetTop : null)
      update()
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(list)
    return () => observer.disconnect()
  }, [dayCount, update])

  useEffect(() => {
    if (box.current) box.current.scrollTop = 0
    update()
  }, [resetKey, update])

  return { box, height, atEnd, onScroll: update }
}

/**
 * 내 크레딧 (SCR-30), from the server: the balance card from 33 (what is left, split into today's attendance part and
 * the invite part, and what was used today) and the activity list from 34 by day (the server's filters, 20 at a time
 * with 「더 많은 활동 기록 보기」).
 */
export default function CreditsPage() {
  const summary = useCreditSummary()
  const [filter, setFilter] = useState<CreditTransactionFilter>('ALL')
  const activity = useCreditActivity(filter)
  const { value: displayTotal } = useCreditDisplay()
  const { state } = useDemo()
  const bankbook = useBankbookMotion()
  const now = useNow()
  const loading = summary.status === 'loading'
  // 「최근 업데이트」: the newest change in the whole list (the server sends no update time), kept while another filter
  // is shown. Set during render when it changes (React's pattern for state that follows other data).
  const [updatedAt, setUpdatedAt] = useState<number | null>(null)
  const newest = filter === 'ALL' && activity.status === 'ready' ? activity.entries[0]?.at ?? null : undefined
  if (newest !== undefined && newest !== updatedAt) setUpdatedAt(newest)

  useEffect(() => {
    void import('@/pages/InvitePage')
  }, [])

  if (loading) {
    return (
      <CreditsAppWindow page="credits" loadingScreen="credits" dashboard>
        <span className="sr-only" role="status" aria-busy="true">
          크레딧 정보를 불러오고 있어요.
        </span>
        <CreditsSkeletonBody />
      </CreditsAppWindow>
    )
  }

  if (summary.status === 'error') {
    return (
      <CreditsAppWindow page="credits">
        <div className="credits-state-box" role="alert">
          <p className="credits-state-title">크레딧 정보를 불러오지 못했어요.</p>
          <Button onClick={summary.retry}>다시 시도</Button>
        </div>
      </CreditsAppWindow>
    )
  }

  const wallet = summary.data
  const total = displayTotal ?? wallet.remaining
  const remainingSeconds = attendanceRemainingSeconds(wallet.attendance, wallet.attendanceExpiresAt, now)
  const days = groupByDay(activity.entries)

  return (
    <CreditsAppWindow page="credits" dashboard>
      <div className="credits-top">
        <div className="credits-intro">
          <p className="credits-badge">
            <WalletIcon size={16} />
            크레딧 지갑
          </p>
          <p className="credits-intro-title type-hero-title" aria-hidden="true">나의 크레딧</p>
          <p className="credits-intro-sub">CAPSULE에서 모은 크레딧을 확인해 보세요.</p>
        </div>

        {/* What is left: the attendance part (gone at the server's `attendanceExpiresAt`, the next day's 05:00) plus the
            invite part (kept), and today's use; the 캡슐 크레딧 통장 beside it (it falls in, opens and writes the
            nickname and the balance). */}
        <div className="credits-stage" key={bankbook.replay} style={bankbook.stageStyle}>
          <section className="credits-hero" aria-labelledby="credits-hero-title">
            <h2 id="credits-hero-title" className="credits-hero-eyebrow">
              <span className="credit-coin inline-flex"><Icon name="coin" size={18} /></span>
              남은 크레딧
            </h2>
            <p className="credits-hero-total">
              {number(total)}
              <span className="credits-unit">크레딧</span>
            </p>
            {updatedAt !== null && (
              <p className="credits-hero-updated">
                <Icon name="clock" size={16} />
                최근 업데이트 <time dateTime={new Date(updatedAt).toISOString()}>{UPDATED_LABEL.format(updatedAt)}</time>
              </p>
            )}
            <dl className="credits-hero-stats" data-count={wallet.business > 0 ? '4' : undefined}>
              <div className="credits-stat">
                <span className="credits-stat-icon" aria-hidden="true"><Icon name="calendar" size={20} /></span>
                <dt>출석 크레딧</dt>
                <dd className="credits-stat-value">{number(wallet.attendance)}<span className="credits-stat-unit">크레딧</span></dd>
                {remainingSeconds !== null && (
                  <>
                    <dd className="credits-stat-note">{clock(remainingSeconds)} 남음</dd>
                    <dd className="sr-only">{attendanceExpiryText(wallet.attendanceExpiresAt, now)}</dd>
                  </>
                )}
              </div>
              <div className="credits-stat">
                <span className="credits-stat-icon" aria-hidden="true"><Icon name="gift" size={20} /></span>
                <dt>초대 크레딧</dt>
                <dd className="credits-stat-value">{number(wallet.invite)}<span className="credits-stat-unit">크레딧</span></dd>
              </div>
              {wallet.business > 0 && (
                <div className="credits-stat">
                  <span className="credits-stat-icon" aria-hidden="true"><Icon name="sparkle" size={20} /></span>
                  <dt>캡슐 지급</dt>
                  <dd className="credits-stat-value">{number(wallet.business)}<span className="credits-stat-unit">크레딧</span></dd>
                </div>
              )}
              <div className="credits-stat">
                <span className="credits-stat-icon" aria-hidden="true"><Icon name="chart" size={20} /></span>
                <dt>오늘 사용</dt>
                <dd className="credits-stat-value">{number(wallet.todayUsed)}<span className="credits-stat-unit">크레딧</span></dd>
              </div>
            </dl>
          </section>
          <CreditBankbook nickname={state.profile.name} balance={total} motion={bankbook.motion} />
        </div>
      </div>

      {/* Every change, newest first and by day (an attendance expiry included), a server page at a time. */}
      <section className="credits-activity" aria-labelledby="credits-activity-title" aria-busy={activity.status === 'loading' || activity.more === 'loading'}>
        <h2 id="credits-activity-title" className="credits-activity-title">
          크레딧 활동 기록
        </h2>
        <Tabs label="크레딧 활동 필터" size="sm" value={filter} onChange={value => setFilter(value as CreditTransactionFilter)} options={CREDIT_FILTERS} />

        {activity.status === 'loading' ? (
          <CreditActivitySkeleton />
        ) : activity.status === 'error' ? (
          <div className="credits-empty-box credits-activity-error" role="alert">
            <p>크레딧 내역을 불러오지 못했어요.</p>
            <Button size="sm" variant="secondary" onClick={activity.retry}>다시 시도</Button>
          </div>
        ) : activity.entries.length === 0 ? (
          <CapsuleEmptyState
            className="credits-empty-box"
            message={
              filter === 'ALL'
                ? `아직 내역이 없어요. 매일 출석하면 ${number(CREDIT_PRICING.dailyAttendance)} 크레딧이 들어와요.`
                : '선택한 항목의 내역이 없어요.'
            }
            action={
              filter === 'ALL' ? (
                <ButtonLink to="/" size="sm" variant="secondary">홈에서 출석하기</ButtonLink>
              ) : filter === 'INVITE' ? (
                <ButtonLink to="/credits/invite" size="sm" variant="secondary">친구 초대하기</ButtonLink>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => setFilter('ALL')}>전체 내역 보기</Button>
              )
            }
          />
        ) : (
          <>
            <CreditDays days={days} resetKey={filter}>
              {days.map(day => (
                <li key={day.key} className="credits-day">
                  <p className="credits-day-label">{DAY_LABEL.format(day.at)}</p>
                  <ul className="credits-day-entries">
                    {day.entries.map(entry => {
                      const positive = entry.change > 0
                      return (
                        <li key={entry.id} className="credits-entry" data-kind={entry.kind}>
                          <span className="credits-entry-icon" aria-hidden="true">
                            <Icon name={entryIcon(entry)} size={18} />
                          </span>
                          <span className="credits-entry-copy">
                            <span className="credits-entry-title">
                              {entry.title}
                              {entry.kind === 'refund' && <span className="credits-entry-tag">환불</span>}
                            </span>
                            <span className="credits-entry-meta">
                              <time dateTime={new Date(entry.at).toISOString()}>{TIME_LABEL.format(entry.at)}</time>
                              {entry.balance !== null && ` · 잔액 ${number(entry.balance)} 크레딧`}
                            </span>
                          </span>
                          <span className="credits-entry-change" data-positive={positive || undefined}>
                            {positive ? '+' : '−'}
                            {number(Math.abs(entry.change))}
                            <span className="credits-entry-unit"> 크레딧</span>
                          </span>
                        </li>
                      )
                    })}
                  </ul>
                </li>
              ))}
            </CreditDays>
            {(activity.hasMore || activity.more === 'error') && (
              <div className="credits-activity-foot">
                {activity.more === 'error' && <p className="credits-activity-more-error" role="alert">더 불러오지 못했어요.</p>}
                <Button size="sm" variant="secondary" loading={activity.more === 'loading'} onClick={() => { void activity.loadMore() }}>
                  {activity.more === 'error' ? '다시 시도' : '더 많은 활동 기록 보기'}
                  {/* Loads more below: a chevron pointing down; none on 「다시 시도」 (icon audit #13). */}
                  {activity.more !== 'error' && <Icon name="chevron" size={16} className="rotate-90" />}
                </Button>
              </div>
            )}
          </>
        )}
      </section>
      {bankbook.tuner}
    </CreditsAppWindow>
  )
}

/** The days on their timeline, three in view and the rest scrolled (useDaysWindow). */
function CreditDays({ days, resetKey, children }: { days: readonly { key: string }[]; resetKey: string; children: ReactNode }) {
  const { box, height, atEnd, onScroll } = useDaysWindow(days.length, resetKey)
  const scrolls = height !== null
  return (
    <div
      ref={box}
      className="credits-days-window"
      data-scrolls={scrolls || undefined}
      data-at-end={atEnd || undefined}
      style={scrolls ? ({ '--credits-days-height': `${height}px` } as CSSProperties) : undefined}
      onScroll={onScroll}
      // Scrollable with the keyboard too (the rows hold no controls to tab to).
      tabIndex={scrolls ? 0 : undefined}
      role={scrolls ? 'region' : undefined}
      aria-label={scrolls ? '날짜별 크레딧 활동 기록' : undefined}
    >
      <ol className="credits-days">{children}</ol>
    </div>
  )
}
