import type { Credits } from '@/shared/api/types'
import { serverCreditsWriter } from './server-credits.ts'

/**
 * API 19 (a reaction line): taken when the request starts. The answer counts only when it carries this `requestId`;
 * then its credit summary goes to the chips (server-credits.ts) — also when a newer state has made the line itself stale
 * (it was still charged), never when the account that asked has signed out meanwhile (another one may be in).
 * Returns whether the answer is this request's (the caller still decides whether its line is current).
 * Dependency-free so the tests import it directly.
 */
export function reactionAnswer(requestId: string): (result: { requestId?: string; credits?: Credits | null }) => boolean {
  const noteCredits = serverCreditsWriter()
  return (result) => {
    if (result.requestId !== requestId) return false
    noteCredits(result.credits)
    return true
  }
}
