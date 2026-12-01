import { Button } from '@/shared/ui/Button'
import { Icon } from '@/shared/ui/Icon'
import { DAILY_LIMIT_COPY } from '../credit-notice'
import '../reply-actions.css'

/**
 * 기본 모드's daily cap is used up (429 `DAILY_CHAT_LIMIT`, #372), over the chat's composer: it says when the chat opens
 * again (00:00) and offers 「고급 모드로 계속」, which switches the connection to 고급 모드 (credits) and sends the line
 * that did not go. Same card as CreditShortNotice. Nothing is retried by itself; the composer keeps what was typed.
 */
export function DailyLimitNotice({ busy, onAdvanced }: { busy: boolean; onAdvanced: () => void }) {
  return (
    <div className="credit-short-notice" role="alert" data-daily-limit>
      <div className="credit-short-notice-head">
        <Icon name="moon" size={18} aria-hidden="true" />
        <p className="credit-short-notice-title">{DAILY_LIMIT_COPY.title}</p>
      </div>
      <p className="credit-short-notice-body">{DAILY_LIMIT_COPY.body}</p>
      <div className="credit-short-notice-actions">
        <Button size="sm" loading={busy} onClick={onAdvanced}>{DAILY_LIMIT_COPY.advanced}</Button>
      </div>
    </div>
  )
}
