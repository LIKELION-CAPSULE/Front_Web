import { useState } from 'react'
import type { SampleAudioStatus } from '../mates/sample-audio.ts'
import type { VoiceSpeech } from '../mates/voice-player.ts'

/**
 * While a voice plays the call screen renews `setTalking(true)` this often: a voice may outlast the stage's talking cap
 * (AlivingRenderer `TALK_CAP_MS`, 12 s, meant for typing left on in a hidden tab).
 */
export const VOICE_TALK_RENEW_MS = 5_000

/**
 * The one place that decides when her mouth talks (the v2 `talk` motion, `setTalking`). The mouth only ever runs the
 * model's own talk motion (an 「O o」 loop, whatever she says); the voice's loudness is not used.
 *
 * - With a voice: the voice's span. On when it really starts sounding, kept through short gaps between pieces, off when
 *   the last piece has played (or the voice is stopped, cut, muted, fails, or the call ends). While a voice is on its way
 *   (`waiting`) the typing text does not move the mouth.
 * - Without a voice: while her line types on screen.
 * - Both: a voice heard during a typing line takes that line over. When the voice ends before the text, the mouth stops
 *   with the voice and does not start again for the rest of that line (no on → off → on).
 */
export type MateTalkInput = {
  /** The voice player's `VoiceSpeech`. */
  voice: VoiceSpeech
  /** A line is typing on screen (chat reply or dialogue box). */
  typing: boolean
  /** The current typing line was taken over by the voice (from the previous step). */
  claimed: boolean
}

/**
 * The voice the mouth follows: the reply voice when there is one, else the tap reaction's pre-made voice
 * (`SampleAudioPlayer`: loading → `waiting`, playing → `speaking`; idle / error → none, so the typing line decides).
 * `silent` (volume 0): neither voice is heard, so none.
 */
export function mateVoiceSpeech(reply: VoiceSpeech, tap: SampleAudioStatus, silent = false): VoiceSpeech {
  // Volume 0 is silence for both voices: nothing is heard, so the typing line decides the mouth (and the frame / tag).
  if (silent) return 'none'
  if (reply !== 'none') return reply
  if (tap === 'playing') return 'speaking'
  if (tap === 'loading') return 'waiting'
  return 'none'
}

export function mateTalking({ voice, typing, claimed }: MateTalkInput): { talking: boolean; claimed: boolean } {
  if (voice === 'speaking') return { talking: true, claimed: typing }
  if (voice === 'waiting') return { talking: false, claimed: claimed && typing }
  return { talking: typing && !claimed, claimed: claimed && typing }
}

/** `mateTalking` across renders: whether the mouth talks now. */
export function useMateTalking(voice: VoiceSpeech, typing: boolean): boolean {
  const [claimed, setClaimed] = useState(false)
  const next = mateTalking({ voice, typing, claimed })
  // Kept from the last render (React's "adjust state while rendering" pattern): settles in the same pass.
  if (next.claimed !== claimed) setClaimed(next.claimed)
  return next.talking
}
