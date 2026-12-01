import { ApiError, toApiError, unwrapApiResponse, type ApiClient } from '../../shared/api/client.ts'
import { serverMessageId } from '../../shared/api/message-id.ts'
import type { ExpressionRef, MessageLine, MessageRequest, MessageResponse, MessageStreamAudio, MessageStreamAudioEnd, MessageStreamReply } from '../../shared/api/types.ts'

/** First send plus two resends with the same `requestId`. */
export const MESSAGE_STREAM_ATTEMPTS = 3

function parseJson(data: string): unknown {
  try { return JSON.parse(data) } catch { return null }
}

function messagePayload(value: unknown): MessageResponse {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ApiError('답장 응답을 확인하지 못했어요.', 502)
  return value as MessageResponse
}

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const text = (value: unknown) => typeof value === 'string' && value.trim() ? value : null

/** A server face `{ name, file }` (20 `lines[].expression`, 28 `audio.expression`): one that names nothing, or is not an object, is no face. */
export function expressionRef(value: unknown): ExpressionRef | null {
  if (!isRecord(value)) return null
  const name = text(value.name), file = text(value.file)
  return name || file ? { ...(name ? { name } : {}), file } : null
}

/**
 * 20 · 28 `done` `lines` (2026-12-01): the reply sentence by sentence with each sentence's face. All or nothing: a
 * missing, empty or malformed list (a line that is not an object or has no text) is `undefined`, and the reply keeps
 * one face (`expression`) as with an old server. A line's face that is not an object is no face (`null`).
 */
export function messageLines(value: unknown): MessageLine[] | undefined {
  if (!Array.isArray(value) || !value.length) return undefined
  const lines: MessageLine[] = []
  for (const item of value) {
    if (!isRecord(item) || !text(item.content)) return undefined
    lines.push({ content: item.content as string, emotion: text(item.emotion), expression: expressionRef(item.expression) })
  }
  return lines
}

/**
 * The response with its `lines` checked (`messageLines`) and its `userMessageId` · `replyMessageId` (#364 · #365)
 * kept as strings: each only when it is usable, else dropped (an old server sends none; the line then gets its id when 32 is read).
 */
function withLines(response: MessageResponse): MessageResponse {
  const { lines: raw, userMessageId: user, replyMessageId: reply, ...rest } = response
  const lines = messageLines(raw)
  const userMessageId = serverMessageId(user), replyMessageId = serverMessageId(reply)
  return { ...rest, ...(lines ? { lines } : {}), ...(userMessageId ? { userMessageId } : {}), ...(replyMessageId ? { replyMessageId } : {}) }
}

/** A 28 `audio` piece with its `expression` checked (`expressionRef`; null: the face before stays). */
export function audioPiece(value: Record<string, unknown>): MessageStreamAudio {
  return { ...(value as MessageStreamAudio), expression: expressionRef(value.expression) }
}

/** User-facing text for `error` event codes; the backend's `message` repeats the code. */
const streamErrorMessages: Record<string, string> = {
  CONNECTION_ENDED: '답장을 받는 사이 연결이 끝났어요. 연결 기록을 확인해 주세요.',
  INTERNAL_ERROR: '답장을 만들지 못했어요. 잠시 후 다시 보내 주세요.',
}

/**
 * `error` event data is the usual error body (`{ code, message, detail }`, e.g. code `CONNECTION_ENDED` or `INTERNAL_ERROR`).
 * The HTTP status is already 200, so the error is told apart by `code`; status 502 here only marks it as not resendable.
 * Plain text data is shown as it is.
 */
export function streamEventError(data: string) {
  const body = parseJson(data)
  if (body && typeof body === 'object') {
    const error = toApiError(502, body, '답장을 받지 못했어요.')
    if (error.code && streamErrorMessages[error.code]) return new ApiError(streamErrorMessages[error.code]!, 502, error.code, error.detail)
    return error
  }
  return new ApiError(data.trim() || '답장을 받지 못했어요.', 502, 'STREAM_ERROR')
}

/**
 * Only a lost connection (status 0, including a stream that ended without `done`) is sent again with the same
 * `requestId`. The server then waits for the original request (up to 8 s) and sends its stored reply as a single
 * `done`, so a reply is never saved twice. Errors before the stream (400, 404, 409, 429) and `error` events are final.
 */
export function isRetryableMessageError(error: unknown) {
  return error instanceof ApiError && error.status === 0
}

/** A line head of the server's internal reply format: 「표정:」 「지문:」 (dropped) and 「말:」 (the spoken line). */
const LABEL_LINE = /^[ \t]*(표정|지문|말)[ \t]*[:：]/
const LABELS = ['표정:', '지문:', '말:']

/**
 * The spoken line of a reply, with the server's internal format taken out (seen in production 2026-11-29: one `reply`
 * mid-stream came as 「표정: 기본\n지문: …\n말:」 before the next ones were the line again). Only line heads count: a
 * reply with a line starting 「표정:」 「지문:」 or 「말:」 keeps just what follows 「말:」 (and the unlabelled lines after
 * it); 「말:」 in the middle of a sentence is left alone. `null`: nothing to show yet (the format with no spoken part so
 * far, or only the first letters of a label) — keep what is on screen instead of blanking it.
 */
export function spokenReply(content: string): string | null {
  const lines = content.split('\n')
  if (!lines.some(line => LABEL_LINE.test(line))) {
    const head = content.trimStart()
    // 「표」 「지문」 「말」 alone may be a label still arriving; one more piece tells.
    return head && LABELS.some(label => label.startsWith(head) && head.length < label.length) ? null : content
  }
  const spoken: string[] = []
  let speaking = false
  for (const line of lines) {
    const label = LABEL_LINE.exec(line)
    if (label) {
      speaking = label[1] === '말'
      if (speaking) spoken.push(line.slice(label[0].length).trimStart())
    } else if (speaking) spoken.push(line)
  }
  const text = spoken.join('\n').trim()
  return text || null
}

type Handlers = {
  /** Every `reply` event: the whole reply so far. */
  onReply: (content: string) => void
  /** 28 `audio` pieces (voice turns, `tts: true`), in order; `audio_end` closes them. Ignored when absent. */
  onAudio?: (audio: MessageStreamAudio) => void
  onAudioEnd?: (end: MessageStreamAudioEnd) => void
  /**
   * The stream is over (after `audio_end`, or cut, or never opened): no more pieces come. With `onAudio` the reply
   * resolves at `done` while the voice keeps streaming, so this is how the player learns the voice is complete.
   */
  onAudioClose?: () => void
  /** Returning false stops resending (logout, another session). */
  alive?: () => boolean
}
type StreamOptions = { attempts?: number; signal?: AbortSignal }

/** API 28 `POST /connections/{id}/messages/stream`: streams one chat reply and resolves with the `done` payload (the API 20 response). */
export async function streamMessage(client: Pick<ApiClient, 'stream'>, connectionId: number, body: MessageRequest, handlers: Handlers, options: StreamOptions = {}): Promise<MessageResponse> {
  const { attempts = MESSAGE_STREAM_ATTEMPTS, signal } = options
  // The last line shown (internal format taken out, spokenReply): kept through a reply with nothing to show yet.
  let shown: string | null = null
  const spoken = (payload: MessageResponse): MessageResponse => {
    const response = withLines(payload)
    if (typeof response.content !== 'string') return response
    return { ...response, content: spokenReply(response.content) ?? shown ?? '' }
  }
  let closed = false
  const close = () => { if (!closed) { closed = true; handlers.onAudioClose?.() } }
  for (let attempt = 1; ; attempt++) {
    try {
      const received: { done?: MessageResponse } = {}
      // A voice turn (`onAudio`): the reply is final at `done`, and the voice pieces that follow it keep streaming.
      let doneArrived: ((value: MessageResponse) => void) | null = null
      const early = handlers.onAudio ? new Promise<MessageResponse>(resolve => { doneArrived = resolve }) : null
      const streaming = client.stream<MessageResponse>(`/connections/${connectionId}/messages/stream`, { method: 'POST', body, signal }, event => {
        // Voice pieces also follow `done`; nothing else does.
        if (event.event === 'audio') { const audio = parseJson(event.data); if (isRecord(audio)) handlers.onAudio?.(audioPiece(audio)); return }
        if (event.event === 'audio_end') { const end = parseJson(event.data); if (end && typeof end === 'object') handlers.onAudioEnd?.(end as MessageStreamAudioEnd); return }
        if (received.done) return
        if (event.event === 'reply') {
          const reply = parseJson(event.data) as MessageStreamReply | null
          const line = typeof reply?.content === 'string' && reply.content ? spokenReply(reply.content) : null
          if (line && line !== shown) { shown = line; handlers.onReply(line) }
        } else if (event.event === 'done') {
          received.done = spoken(messagePayload(unwrapApiResponse<MessageResponse>(parseJson(event.data))))
          ;(doneArrived as ((value: MessageResponse) => void) | null)?.(received.done)
        } else if (event.event === 'error') throw streamEventError(event.data)
      })
      let firstOutcome: Awaited<typeof streaming> | null = null
      if (early) {
        const first = await Promise.race([early.then(done => ({ done })), streaming.then(outcome => ({ outcome }))])
        if ('done' in first) {
          // Whatever happens to the rest of the stream, the reply stands; only the voice ends there.
          void streaming.then(close, close)
          return first.done
        }
        firstOutcome = first.outcome
      }
      const outcome = firstOutcome ?? await streaming
      // A JSON fallback was already unwrapped by ApiClient; SSE done accepts both the payload and its envelope.
      if (outcome.type === 'json') { const payload = spoken(messagePayload(outcome.data)); close(); return payload }
      if (received.done) { close(); return received.done }
      throw new ApiError('답장이 중간에 끊겼어요. 다시 시도해 주세요.', 0, 'STREAM_INTERRUPTED')
    } catch (error) {
      if (attempt >= attempts || signal?.aborted || !isRetryableMessageError(error) || handlers.alive?.() === false) { close(); throw error }
    }
  }
}

/** API 20 `POST /connections/{id}/messages`: the same request answered with one JSON response (no streaming, no voice). */
export async function postMessage(client: Pick<ApiClient, 'request'>, connectionId: number, body: MessageRequest) {
  const raw = await client.request<MessageResponse>(`/connections/${connectionId}/messages`, { method: 'POST', body })
  const response = isRecord(raw) ? withLines(raw) : raw
  return typeof response?.content === 'string' ? { ...response, content: spokenReply(response.content) ?? '' } : response
}
