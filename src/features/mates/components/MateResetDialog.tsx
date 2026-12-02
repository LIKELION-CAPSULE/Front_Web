import type { ReactNode, RefObject } from 'react'
import { MATE_RESET_CLEARS, MATE_RESET_KEEPS } from '@/features/mates/mate-contract'
import { Button } from '@/shared/ui/Button'
import { withParticle } from '@/shared/lib/korean'
import { Dialog } from '@/shared/ui/Dialog'
import { FeedbackMessage } from '@/shared/ui/FeedbackMessage'
import '@/features/auth/login-backgrounds/desktop/desktop.css'
import '@/features/mates/mates.css'

/**
 * 「대화 초기화」's confirmation (47), opened from the call screen's chat panel ⋯ menu (CallChatMenu): what goes (the chat and
 * what the mate remembered), what stays (intimacy, opened expressions, records, credits) and that it cannot be undone.
 */
export function MateResetDialog({ open, mateName, busy, canReset, error, note, returnFocus, onConfirm, onClose }: {
  open: boolean
  mateName: string
  busy: boolean
  canReset: boolean
  error: { tone: 'error' | 'warning'; text: string } | null
  /** An extra line under the scope (the call screen: the call goes on). */
  note?: ReactNode
  /** Opened from a menu item that is gone by then: focus returns to the menu button. */
  returnFocus: RefObject<HTMLElement | null>
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <Dialog
      open={open}
      title={`${withParticle(mateName, '과', '와')}의 대화를 초기화할까요?`}
      tone="danger"
      onClose={onClose}
      dismissible={!busy}
      // 「취소」 is the way back (Esc and the backdrop do the same), so no X in the header (2026-11-26).
      showCloseButton={false}
      returnFocus={returnFocus}
      className="mate-reset-dialog"
    >
      <dl className="mate-reset-scope">
        <div>
          <dt>지워지는 것</dt>
          <dd>{MATE_RESET_CLEARS.join(', ')}</dd>
        </div>
        <div>
          <dt>그대로 남는 것</dt>
          <dd>{MATE_RESET_KEEPS.join(', ')}</dd>
        </div>
      </dl>
      {note && <p className="mt-3 text-muted">{note}</p>}
      <p className="mt-3 text-danger">초기화한 대화는 되돌릴 수 없어요.</p>
      {error && <FeedbackMessage tone={error.tone} className="mt-4">{error.text}</FeedbackMessage>}
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="secondary" disabled={busy} onClick={onClose} data-dialog-initial-focus>
          취소
        </Button>
        <Button variant="danger-solid" loading={busy} disabled={!canReset || busy} onClick={onConfirm}>
          초기화하기
        </Button>
      </div>
    </Dialog>
  )
}
