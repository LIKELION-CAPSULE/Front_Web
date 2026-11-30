import { useEffect, useRef } from 'react'
import { Button } from '@/shared/ui/Button'
import { Icon } from '@/shared/ui/Icon'
import './day-list.css'

export const DAY_LIST_COPY = {
  more: '연결 더 보기',
  failedMore: '더 불러오지 못했어요.',
  retry: '다시 시도',
  added: (count: number) => `연결 ${count}개를 더 불러왔어요.`,
  done: '이날 연결을 모두 불러왔어요.',
} as const

/**
 * Under the selected day's rows once 54 lists them (RecordsPage): 「연결 더 보기」 while more pages are left, the failed
 * read with 「다시 시도」 (the credits ledger's footer), and a screen reader line for the rows a page added. After a page
 * loaded from this button, focus goes to its first new row (the button may be gone: the day's list is complete).
 */
export function DayListMore({
  hasMore,
  more,
  added,
  done,
  rows,
  onMore,
}: {
  hasMore: boolean
  more: 'idle' | 'loading' | 'error'
  /** Rows the last page added (null before any). */
  added: number | null
  done: boolean
  /** Rows on screen. */
  rows: number
  onMore: () => void
}) {
  const footRef = useRef<HTMLDivElement>(null)
  const fromButton = useRef(false)
  useEffect(() => {
    if (!added || !fromButton.current) return
    fromButton.current = false
    const row = footRef.current?.closest('.records-day-detail')?.querySelectorAll<HTMLElement>('.records-day-list > li > a')[rows - added]
    row?.focus({ preventScroll: false })
  }, [added, rows])
  const announce = added === null ? '' : added > 0 ? `${DAY_LIST_COPY.added(added)}${done ? ` ${DAY_LIST_COPY.done}` : ''}` : done ? DAY_LIST_COPY.done : ''
  return (
    <div ref={footRef} className="records-day-more" data-records-day-more>
      <p className="sr-only" role="status">{announce}</p>
      {(hasMore || more === 'error') && (
        <div className="records-day-more-actions">
          {more === 'error' && <p className="records-day-more-error" role="alert">{DAY_LIST_COPY.failedMore}</p>}
          <Button
            size="sm"
            variant="secondary"
            loading={more === 'loading'}
            onClick={() => {
              fromButton.current = true
              onMore()
            }}
          >
            {more === 'error' ? DAY_LIST_COPY.retry : DAY_LIST_COPY.more}
            {more !== 'error' && <Icon name="chevron" size={16} className="rotate-90" />}
          </Button>
        </div>
      )}
    </div>
  )
}
