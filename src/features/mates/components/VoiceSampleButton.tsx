import { useEffect, useState, useSyncExternalStore } from 'react'
import { Button } from '@/shared/ui/Button'
import { Icon, type IconName } from '@/shared/ui/Icon'
import { FeedbackMessage } from '@/shared/ui/FeedbackMessage'
import { SampleAudioPlayer } from '../sample-audio'
import { useConnectionSettings } from '../connection-preferences-context'
import { mateVoicePlayback } from '../connection-preferences'

export type VoiceSampleStatus = 'idle' | 'loading' | 'playing' | 'error'

export function VoiceSampleButton({
  url,
  disabled,
  onStatusChange,
  label = '목소리 듣기',
  idleIcon = 'volume',
  iconSize = 15,
  className,
}: {
  url?: string
  disabled: boolean
  onStatusChange?: (status: VoiceSampleStatus) => void
  /** The button's one name, whatever plays: the state is `aria-pressed` (and the icon), not a flipping label. */
  label?: string
  /** The icon while nothing plays (it turns into a pause while it plays). */
  idleIcon?: IconName
  iconSize?: number
  className?: string
}) {
  const [player] = useState(() => new SampleAudioPlayer())
  // The voice volume and speed of the settings (T-3, T-4), from the one place mate voice reads them.
  const settings = useConnectionSettings()
  useEffect(() => { player.setPlayback(mateVoicePlayback(settings)) }, [player, settings])
  const status = useSyncExternalStore(player.subscribe, player.getSnapshot, () => 'idle') as VoiceSampleStatus
  const active = status === 'playing' || status === 'loading'
  useEffect(() => () => player.stop(), [player, url])
  useEffect(() => { if (disabled) player.stop() }, [player, disabled])
  useEffect(() => {
    onStatusChange?.(status)
  }, [status, onStatusChange])

  return (
    <div className={className ? `mate-voice-sample ${className}` : 'mate-voice-sample'}>
      <div className="mate-voice-sample-row">
        <Button
          variant="secondary"
          size="sm"
          className="mate-voice-sample-btn"
          disabled={!url || disabled}
          aria-pressed={active}
          aria-busy={status === 'loading' || undefined}
          onClick={() => {
            if (active) player.stop()
            else if (url) void player.play(url)
          }}
        >
          <Icon name={active ? 'pause' : idleIcon} size={iconSize} />
          {label}
        </Button>
        {status === 'playing' && (
          <span className="mate-voice-wave" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </span>
        )}
      </div>
      {status === 'error' && (
        <FeedbackMessage tone="error" className="mate-voice-error mt-2">
          요청을 처리하지 못했어요.
        </FeedbackMessage>
      )}
    </div>
  )
}
