import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useConnectionSettings } from './connection-preferences-context'
import { mateVoiceOn, mateVoicePlayback } from './connection-preferences'
import { claimClosingAudio, shouldPlayClosingAudio } from './closing-audio'
import { SampleAudioPlayer, type SampleAudioStatus } from './sample-audio'

/**
 * The voice starts no earlier than this after the record appeared: the card's entrance after a hang-up (900 ms, then the
 * closing line's own step, capsule-record-card.css `data-reveal`) has brought the line on screen by then.
 */
export const CLOSING_AUDIO_MIN_DELAY_MS = 1_800

/** The voice starts at the latest this long after the record opened, even when the mate's stage never reports ready. */
export const CLOSING_AUDIO_STAGE_WAIT_MS = 6_000

/**
 * The connection record's closing voice (closing-audio.ts): plays once, on the record straight after the hang-up, once the
 * line and the mate are on screen (`onStageSettled` and `CLOSING_AUDIO_MIN_DELAY_MS`, at the latest `CLOSING_AUDIO_STAGE_WAIT_MS`), with 메이트 음성 on, at the settings' volume
 * and speed; the pre-made file costs no credits. `speaking` is the one value for her mouth (the sound's span, like a tap's
 * voice on the call screen: on while it sounds, off when it ends or the screen goes). A browser that refuses the sound
 * without a gesture is skipped quietly; `offer` then asks for a small play button (and keeps it while the voice plays so it
 * can be stopped). Leaving the screen stops and releases the sound.
 */
export function useClosingLineAudio({ connectionId, url, fresh }: { connectionId: string | undefined; url: string | undefined; fresh: boolean }) {
  const settings = useConnectionSettings()
  const [player] = useState(() => new SampleAudioPlayer())
  useEffect(() => { player.setPlayback(mateVoicePlayback(settings)) }, [player, settings])
  useEffect(() => () => player.stop(), [player])
  const status = useSyncExternalStore(player.subscribe, player.getSnapshot, () => 'idle') as SampleAudioStatus

  const voiceOn = mateVoiceOn(settings)
  const audible = voiceOn && settings.volume > 0
  const allowed = shouldPlayClosingAudio({ fresh, url, voiceOn, volume: settings.volume })

  const [stageReady, setStageReady] = useState(false)
  const onStageSettled = useCallback(() => setStageReady(true), [])
  const [shown, setShown] = useState(false)
  const [waited, setWaited] = useState(false)
  useEffect(() => {
    if (!allowed) return
    const early = setTimeout(() => setShown(true), CLOSING_AUDIO_MIN_DELAY_MS)
    const late = setTimeout(() => setWaited(true), CLOSING_AUDIO_STAGE_WAIT_MS)
    return () => { clearTimeout(early); clearTimeout(late) }
  }, [allowed])

  // The claim survives the effect running twice (React StrictMode) in a ref, so the second run plays again instead of finding it taken.
  const claimedFor = useRef<string | null>(null)
  const go = allowed && ((stageReady && shown) || waited)
  useEffect(() => {
    if (!go || !url || !connectionId) return
    if (claimedFor.current !== connectionId) {
      if (!claimClosingAudio(connectionId)) return
      claimedFor.current = connectionId
    }
    void player.play(url)
    return () => player.stop()
  }, [go, url, connectionId, player])

  const playing = status === 'playing' || status === 'loading'
  const toggle = useCallback(() => {
    if (!url) return
    if (player.getSnapshot() === 'playing' || player.getSnapshot() === 'loading') player.stop()
    else void player.play(url)
  }, [player, url])

  return {
    /** The sound is sounding now: her mouth moves, nothing else says "speaking" on the record. */
    speaking: status === 'playing' && audible,
    /** A play / stop button: only when the browser refused the automatic play, and while the voice plays after that. */
    offer: Boolean(url) && audible && fresh && player.autoplayBlocked,
    playing,
    toggle,
    onStageSettled,
  }
}
