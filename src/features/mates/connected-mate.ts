import { withParticle } from '../../shared/lib/korean.ts'
import { launchMateId, type AvailableMate } from './catalog.ts'

/**
 * The launch mate a server mate is shown as (catalog.ts `launchMateId`: the /home card with that id, else the launch
 * profile its server name maps to). The server may list one persona twice (서진 id 2 and 3): /home's card stands for one
 * of them, and a connection with the other one is still that mate's. A non-launch server mate (「말포이」): undefined.
 */
export function frontMateOf(characterId: string | undefined, serverName: string | undefined, mates: readonly AvailableMate[]): AvailableMate | undefined {
  const id = launchMateId({ id: characterId, name: serverName }, mates)
  return id ? mates.find(value => value.id === id) : undefined
}

/**
 * Which mate a connection really is with. A start refused as already in progress continues that connection (409
 * `detail.connectionId`), which may be with another mate (another tab or device): it stays that mate's, never relabelled
 * as the one asked for, and the call screen says why (`notice`). `frontId` is the launch mate the connection was already
 * matched to (by id or by server name, DemoProvider `installSession`).
 *
 * `mate` is undefined when the connection's mate is none of the launch mates: callers must not fall back to the mate
 * asked for (use-connect-mate.ts).
 */
export function connectedMate(requested: AvailableMate, characterId: string | undefined, mates: readonly AvailableMate[], frontId?: string): { mate: AvailableMate | undefined; notice: string | null } {
  const mate = (frontId ? mates.find(value => value.id === frontId) : undefined) ?? mates.find(value => value.characterId === characterId)
  if (mate?.id === requested.id) return { mate: requested, notice: null }
  return {
    mate,
    notice: mate
      ? `다른 곳에서 ${withParticle(mate.name, '과', '와')} 연결 중이었어요. 그 연결을 이어서 할게요.`
      : '다른 곳에서 다른 메이트와 연결 중이었어요. 그 연결을 이어서 할게요.',
  }
}

/**
 * The call screen's mate for a connection: the launch mate, with the connection's own server mate id when it is the
 * other entry under the same name, so messages are sent to and read from the mate the connection is with.
 */
export function withConnectionCharacter(mate: AvailableMate | undefined, connection: { characterIds: readonly string[]; roomId?: string } | null | undefined): AvailableMate | undefined {
  const characterId = connection?.characterIds[0]
  if (!mate || !characterId || characterId === mate.characterId) return mate
  return { ...mate, characterId, roomId: connection.roomId ?? characterId }
}

type RunningConnection = {
  /** This tab's connection (DemoProvider `activeSession`; `mateId` once matched to a launch mate). */
  session: { mateId?: string; characterIds: readonly string[] } | null | undefined
  /** The account's connection to continue (8 · 11 `activeConnection`). */
  summary: { mateId?: number; mateName?: string } | null | undefined
}

/**
 * The launch mate a running connection is with: this tab's (by its matched mate, else its server id), else the account's
 * one to continue — by id or by server name (`frontMateOf`), so either server entry of a persona listed twice is that mate.
 * Undefined: no connection, or none of the launch mates.
 */
export function runningMateOf({ session, summary }: RunningConnection, mates: readonly AvailableMate[]): AvailableMate | undefined {
  if (session) return session.mateId ? mates.find(value => value.id === session.mateId) : frontMateOf(session.characterIds[0], undefined, mates)
  if (!summary) return undefined
  return frontMateOf(summary.mateId === undefined ? undefined : String(summary.mateId), summary.mateName, mates)
}

export type EntryConnection =
  | { kind: 'none' }
  | { kind: 'resume' }
  /** `mate`: the launch mate the running connection is with (undefined: none of them); `name`: its name when known. */
  | { kind: 'other'; mate: AvailableMate | undefined; name: string | undefined }

/**
 * What /connect/:mateId says before a call about a connection already running (`runningMateOf`). `resume` only when that
 * connection is this mate's; a connection with another mate is `other`, so the page names that mate and links to its
 * call instead of offering to 「다시 연결」 this one.
 */
export function entryConnection(mate: AvailableMate, running: RunningConnection, mates: readonly AvailableMate[]): EntryConnection {
  if (!running.session && !running.summary) return { kind: 'none' }
  const other = runningMateOf(running, mates)
  if (other?.id === mate.id) return { kind: 'resume' }
  const name = other?.name ?? (running.session ? undefined : running.summary?.mateName?.trim() || undefined)
  return { kind: 'other', mate: other, name }
}
