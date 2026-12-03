import { Button } from '@/shared/ui/Button'
import { FeedbackMessage } from '@/shared/ui/FeedbackMessage'
import { Icon } from '@/shared/ui/Icon'
import type { ReactNode } from 'react'
import type { AvailableMate } from '../catalog'
import { useConnectMate, type ConnectOptions } from '../use-connect-mate'

export function ConnectMateButton({
  mate,
  label = '연결하기',
  disabled = false,
  errorPlacement = 'below',
  pickup = false,
  episode,
  picker,
}: {
  mate: AvailableMate
  label?: string
  disabled?: boolean
  errorPlacement?: 'below' | 'above'
  /** Play the "picking up the phone" motion (pickup-sequence.ts) while connecting, as the home CTA does. */
  pickup?: boolean
  /** 세계관 선택 (2026-12-03): connect in this world (51 before 16; world-select.ts `worldConnectOption`). */
  episode?: ConnectOptions['episode']
  /** The world picker beside the button (WorldSelectPicker), given the button's busy state; none: the button alone. */
  picker?: (busy: boolean) => ReactNode
}) {
  const { connect, busy, error } = useConnectMate(mate)
  const button = <Button onClick={() => { if (!disabled) void connect({ pickup, episode }) }} loading={busy} disabled={disabled}><Icon name="phone" size={18} />{label}</Button>
  return <div className="mate-connect-action">
    {error && errorPlacement === 'above' && <FeedbackMessage tone="error">{error}</FeedbackMessage>}
    {picker ? <div className="world-pick-row">{button}{picker(busy)}</div> : button}
    {error && errorPlacement === 'below' && <FeedbackMessage tone="error">{error}</FeedbackMessage>}
  </div>
}
