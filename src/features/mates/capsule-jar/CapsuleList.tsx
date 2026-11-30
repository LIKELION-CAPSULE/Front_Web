import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Button } from '@/shared/ui/Button'
import { CapsuleEmptyState } from '@/shared/ui/CapsuleEmptyState'
import { Icon } from '@/shared/ui/Icon'
import { CapsuleSlot } from '@/features/mates/components/CapsuleSlot'
import type { CapsuleJarTheme, CapsuleRecord } from './capsule-jar-types.ts'

/**
 * Where the 「목록으로 보기」 rows come from: 54 끝난 연결 목록 for the mate (2026-12-01), page by page, merged with the
 * scene's connections (37's newest five, which show at once). Without it the list is the scene's connections alone.
 */
export type CapsuleListSource = {
  /** Every connection read so far, newest first (the scene's included). */
  rows: readonly CapsuleRecord[]
  /** The first page of the full list. */
  status: 'loading' | 'ready' | 'error'
  hasMore: boolean
  more: 'idle' | 'loading' | 'error'
  /** Rows the last page added (null before any). */
  added: number | null
  done: boolean
  onMore: () => void
  onRetry: () => void
}

export const CAPSULE_LIST_COPY = {
  loading: '캡슐 목록을 불러오고 있어요.',
  failed: '나머지 캡슐을 불러오지 못했어요.',
  failedMore: '더 불러오지 못했어요.',
  retry: '다시 시도',
  more: '캡슐 더 보기',
  added: (count: number) => `캡슐 ${count}개를 더 불러왔어요.`,
  done: '모든 캡슐을 다 봤어요.',
  empty: '아직 모인 캡슐이 없어요.',
} as const

/** Slot rows here: a little taller than the column's (a finger's height), the column's own row style. */
const ROW_STYLE = { '--slot-h': '44px' } as CSSProperties

/**
 * 「목록으로 보기」 of 내 메이트 (CapsuleJar's list mode): every connection with the mate as the 「최근 캡슐」 rows
 * (date · time band, keepsake and NEW tags, 「50분 · 캡슐 5개」; a row opens its record card), newest first. The next
 * page loads when 「캡슐 더 보기」 at the end scrolls into view, or when it is pressed; rows are only added below, so the
 * scroll position stays. Keepsakes (`keepsakeOf`) are the scene's: only its connections have one (see MyMatesPage).
 */
export function CapsuleList({
  rows,
  source,
  theme,
  keepsakeOf,
  freshIds,
  emptyAction,
  onOpen,
}: {
  rows: readonly CapsuleRecord[]
  source?: CapsuleListSource
  theme: CapsuleJarTheme
  keepsakeOf: (id: string) => number
  freshIds: ReadonlySet<string>
  emptyAction: ReactNode
  onOpen: (id: string) => void
}) {
  const listRef = useRef<HTMLDivElement>(null)
  const [thisYear] = useState(() => new Date(Date.now() + 9 * 3_600_000).getUTCFullYear())
  const moreRef = useRef<HTMLDivElement>(null)
  const status = source?.status ?? 'ready'
  const more = source?.more ?? 'idle'
  const hasMore = source?.hasMore ?? false
  const onMore = source?.onMore
  // Scrolling to the end reads the next page (never after a failure: that waits for 「다시 시도」).
  useEffect(() => {
    const root = listRef.current
    const target = moreRef.current
    if (!root || !target || !hasMore || more !== 'idle' || !onMore || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) onMore()
    }, { root, rootMargin: '0px 0px 120px 0px' })
    observer.observe(target)
    return () => observer.disconnect()
  }, [hasMore, more, onMore])

  // After a page from 「캡슐 더 보기」 (focus on it), focus goes to the first new row: the button may be gone.
  const fromButton = useRef(false)
  const added = source?.added ?? null
  useEffect(() => {
    if (!added || !fromButton.current) return
    fromButton.current = false
    listRef.current?.querySelectorAll<HTMLElement>('.capsule-jar-slots > li > button')[rows.length - added]?.focus({ preventScroll: true })
  }, [added, rows.length])

  if (rows.length === 0) {
    return (
      <div className="capsule-jar-list" ref={listRef}>
        {status === 'loading' ? (
          <p className="capsule-jar-list-status" role="status">{CAPSULE_LIST_COPY.loading}</p>
        ) : status === 'error' ? (
          <div className="capsule-jar-list-foot" role="alert">
            <p className="capsule-jar-list-error">{CAPSULE_LIST_COPY.failed}</p>
            <Button size="sm" variant="secondary" onClick={source?.onRetry}>{CAPSULE_LIST_COPY.retry}</Button>
          </div>
        ) : (
          <CapsuleEmptyState className="capsule-jar-list-empty" message={CAPSULE_LIST_COPY.empty} action={emptyAction} />
        )}
      </div>
    )
  }

  const announce = added ? `${CAPSULE_LIST_COPY.added(added)}${source?.done ? ` ${CAPSULE_LIST_COPY.done}` : ''}` : ''
  return (
    <div className="capsule-jar-list" ref={listRef}>
      <ul className="capsule-jar-slots" style={ROW_STYLE} aria-label={`캡슐 ${rows.length}개`}>
        {rows.map((capsule) => (
          <li key={capsule.id}>
            <CapsuleSlot
              connection={capsule}
              theme={theme}
              keepsakeHours={keepsakeOf(capsule.id) || undefined}
              isNew={freshIds.has(capsule.id)}
              thisYear={thisYear}
              onOpen={() => onOpen(capsule.id)}
            />
          </li>
        ))}
      </ul>
      <p className="sr-only" role="status">{announce}</p>
      {source && (
        <div ref={moreRef} className="capsule-jar-list-foot">
          {status === 'loading' ? (
            <p className="capsule-jar-list-status" role="status">{CAPSULE_LIST_COPY.loading}</p>
          ) : status === 'error' ? (
            <>
              <p className="capsule-jar-list-error" role="alert">{CAPSULE_LIST_COPY.failed}</p>
              <Button size="sm" variant="secondary" onClick={source.onRetry}>{CAPSULE_LIST_COPY.retry}</Button>
            </>
          ) : hasMore || more === 'error' ? (
            <>
              {more === 'error' && <p className="capsule-jar-list-error" role="alert">{CAPSULE_LIST_COPY.failedMore}</p>}
              <Button
                size="sm"
                variant="secondary"
                loading={more === 'loading'}
                onClick={() => {
                  fromButton.current = true
                  source.onMore()
                }}
              >
                {more === 'error' ? CAPSULE_LIST_COPY.retry : CAPSULE_LIST_COPY.more}
                {more !== 'error' && <Icon name="chevron" size={16} className="rotate-90" />}
              </Button>
            </>
          ) : source.done ? (
            <p className="capsule-jar-list-status">{CAPSULE_LIST_COPY.done}</p>
          ) : null}
        </div>
      )}
    </div>
  )
}
