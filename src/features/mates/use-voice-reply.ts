import { useEffect, useState, useSyncExternalStore } from 'react'
import { VoicePlayer } from './voice-player'

const GESTURES = ['pointerdown', 'click', 'keydown', 'touchend'] as const

/**
 * The connection screen's voice player: one per call screen, the T-3 volume applied, and sound allowed on the first
 * pointer or key press in the call tab or its PiP window (the browser's autoplay rule). Its audio context is prepared
 * when the screen opens (`availability`: voice is asked for only once it is `ready`). Stops and closes on unmount.
 */
export function useVoiceReply({ volume, windows }: { volume: number; windows: readonly (Window | null)[] }) {
  const [player] = useState(() => new VoicePlayer())
  const status = useSyncExternalStore(player.subscribe, player.getSnapshot, () => 'idle' as const)
  const availability = useSyncExternalStore(player.subscribe, player.getAvailability, () => 'pending' as const)
  /** Whether she is audibly speaking (voice-player.ts `VoiceSpeech`): the mouth follows this (mate-talking.ts). */
  const speech = useSyncExternalStore(player.subscribe, player.getSpeech, () => 'none' as const)
  useEffect(() => { player.setVolume(volume / 100) }, [player, volume])
  useEffect(() => {
    player.prepare()
    return () => player.release()
  }, [player])
  const [first, second] = windows
  useEffect(() => {
    const surfaces = [first, second].filter((value): value is Window => Boolean(value))
    for (const surface of surfaces) for (const type of GESTURES) surface.addEventListener(type, player.unlock, { capture: true, passive: true })
    return () => { for (const surface of surfaces) for (const type of GESTURES) surface.removeEventListener(type, player.unlock, { capture: true }) }
  }, [player, first, second])
  return { player, status, availability, speech }
}
