import { ApiError } from '../../shared/api/client.ts'
import type { StateEvent } from './presence-clock.ts'

type Outbox = {
  alive: boolean
  outbox: StateEvent[]
  draining: Promise<void> | null
  flow: { revision: number }
}

/** Non-recoverable 4xx event errors (excluding auth/timeout/rate-limit/ended) must not head-of-line block later events. */
function isNonRetryableEventError(error: unknown): boolean {
  return error instanceof ApiError
    && error.status >= 400
    && error.status < 500
    && error.status !== 401
    && error.status !== 408
    && error.status !== 429
    && error.code !== 'CONNECTION_ENDED'
}

/** Finish the in-flight event, but never send the next event after its study screen is gone. */
export function flushSessionOutbox<T>(current: Outbox, send: (event: StateEvent) => Promise<T>, onSent: (result: T, event: StateEvent, revision: number) => void): Promise<void> {
  if (current.draining) return current.draining
  const task = (async () => {
    while (current.alive && current.outbox.length) {
      const event = current.outbox[0]!
      const revision = current.flow.revision
      let result: T
      try {
        result = await send(event)
      } catch (error) {
        if (isNonRetryableEventError(error)) current.outbox.shift()
        throw error
      }
      current.outbox.shift()
      if (current.alive) onSent(result, event, revision)
    }
  })()
  current.draining = task
  const cleanup = () => { if (current.draining === task) current.draining = null }
  void task.then(cleanup, cleanup)
  return task
}
