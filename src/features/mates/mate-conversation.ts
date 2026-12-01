/**
 * 31 `hasConversation: false` says there is nothing in the chat room (32) yet, so the call screen does not read it. It is
 * only true until the first connection: 16 · 17 put her greeting there and each line said adds to it. These keep that
 * answer from blocking 32 once a connection with the mate started or a line was sent (this SPA session).
 */

/** The call screen reads 32 when the chat is open — never blocked while a connection runs, whatever 31 said before it. */
export function chatHistoryWanted({ open, userId, characterId, hasConversation, activeConnectionId }: {
  open: boolean
  userId: number | undefined
  characterId: string | undefined
  hasConversation: boolean | undefined
  activeConnectionId: string | null
}): boolean {
  return open && userId !== undefined && Boolean(characterId) && (hasConversation !== false || activeConnectionId !== null)
}

type WithConversation = { hasConversation?: boolean }

/**
 * The mate details with `hasConversation: true` for these mates (a connection started or resumed, or a line was sent).
 * Only a detail that said false changes; the same object when nothing does.
 */
export function withConversation<T extends WithConversation>(details: Readonly<Record<string, T>>, mateIds: readonly string[]): Readonly<Record<string, T>> {
  let next: Record<string, T> | null = null
  for (const id of mateIds) {
    const detail = (next ?? details)[id]
    if (detail?.hasConversation !== false) continue
    next ??= { ...details }
    next[id] = { ...detail, hasConversation: true }
  }
  return next ?? details
}

/**
 * A 31 read landing after this session already knew of a conversation (a read sent before the connection started):
 * its `false` is older than that and does not take it back. A 47 reset drops the detail, so then nothing is kept.
 */
export function keepConversation<T extends WithConversation>(previous: T | undefined, loaded: T): T {
  return loaded.hasConversation === false && previous?.hasConversation === true ? { ...loaded, hasConversation: true } : loaded
}
