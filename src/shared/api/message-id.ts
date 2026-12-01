/**
 * A server line id (32 `messageId`, 20 · 28 `userMessageId` · `replyMessageId`; a number or a string, backend #353 ·
 * #354 · #364 · #365) as a string; undefined when absent or unusable (not a positive whole number, not a string with text).
 * 55 (delete) takes it as is.
 */
export function serverMessageId(value: unknown): string | undefined {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0 ? String(value) : undefined
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}
