import { useEffect, useId, useRef, useState } from 'react'
import { useBackend } from '@/features/backend/backend-context'
import { CALL_RESET_DONE, callResetErrorMessage, isCallResetRefused } from '@/features/mates/call-chat-reset'
import { MateResetDialog } from '@/features/mates/components/MateResetDialog'
import { Icon } from '@/shared/ui/Icon'

/**
 * The call screen's chat panel ⋯ menu (next to the close X): 「대화 초기화」 (47) behind a confirmation (MateResetDialog) that
 * says what goes and what stays. It is the only place to reset (내 메이트's ⋯ menu was removed, 2026-12-02).
 * The call goes on (timer, intimacy card, world chip); only the talk starts over. While a reply is on its way (or 누르고
 * 말하기 is listening or sending) the item is `aria-disabled` and says why (`blockedReason`). An older server that still
 * refuses during a connection (409) leaves the chat as it was and says so in the dialog.
 */
export function CallChatMenu({ mateId, mateName, blockedReason, onBusyChange, onReset }: {
  mateId: string
  mateName: string
  /** Why the reset cannot run now (tooltip, `aria-disabled`), or null. */
  blockedReason: string | null
  /** The request is on its way: the page holds the composer and 누르고 말하기. */
  onBusyChange?: (busy: boolean) => void
  /** After the server and this browser dropped the talk: the page empties its own lines and says `announcement`. */
  onReset: (announcement: string) => void
}) {
  const { resetMateConversation } = useBackend()
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ tone: 'error' | 'warning'; text: string } | null>(null)
  const pending = useRef(false)
  const mounted = useRef(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const id = useId()
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  useEffect(() => {
    if (!menuOpen) return
    menu.current?.querySelector<HTMLButtonElement>('button')?.focus()
    const pointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('pointerdown', pointer)
    return () => document.removeEventListener('pointerdown', pointer)
  }, [menuOpen])
  function close() {
    if (pending.current) return
    setConfirm(false)
  }
  async function reset() {
    if (pending.current || !resetMateConversation) return
    pending.current = true
    setBusy(true)
    onBusyChange?.(true)
    setError(null)
    try {
      await resetMateConversation(mateId)
      if (mounted.current) {
        setConfirm(false)
        onReset(CALL_RESET_DONE)
      }
    } catch (reason) {
      // 409 from an older server: nothing changed; the dialog stays so the line can be read.
      if (mounted.current) setError({ tone: isCallResetRefused(reason) ? 'warning' : 'error', text: callResetErrorMessage(reason) })
    } finally {
      pending.current = false
      if (mounted.current) setBusy(false)
      onBusyChange?.(false)
    }
  }
  return (
    <div ref={root} className="connection-chat-menu">
      <button
        ref={trigger}
        type="button"
        className="connection-chat-menu-trigger"
        aria-label="채팅 메뉴"
        title="대화 초기화 등"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-controls={menuOpen ? id : undefined}
        onClick={() => setMenuOpen(value => !value)}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            setMenuOpen(true)
          }
        }}
      >
        <Icon name="more" size={18} />
      </button>
      {menuOpen && (
        <div
          ref={menu}
          id={id}
          role="menu"
          aria-label="채팅 메뉴"
          className="connection-chat-menu-panel"
          onKeyDown={event => {
            if (event.key === 'Escape') {
              event.preventDefault()
              setMenuOpen(false)
              trigger.current?.focus()
            }
            if (event.key === 'Tab') {
              setMenuOpen(false)
              trigger.current?.focus()
            }
          }}
        >
          <button
            type="button"
            role="menuitem"
            aria-disabled={blockedReason ? true : undefined}
            title={blockedReason ?? undefined}
            disabled={!resetMateConversation}
            onClick={() => {
              // `aria-disabled` keeps the item focusable (the reason stays readable); it does nothing.
              if (blockedReason) return
              setMenuOpen(false)
              setError(null)
              setConfirm(true)
            }}
          >
            대화 초기화
          </button>
          {blockedReason && <p className="connection-chat-menu-reason" role="note">{blockedReason}</p>}
        </div>
      )}
      <MateResetDialog
        open={confirm}
        mateName={mateName}
        busy={busy}
        canReset={Boolean(resetMateConversation) && !blockedReason}
        error={error}
        note="통화는 그대로 이어져요."
        returnFocus={trigger}
        onConfirm={() => { void reset() }}
        onClose={close}
      />
    </div>
  )
}
