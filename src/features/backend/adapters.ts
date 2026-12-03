import type { ActiveSession, DemoState, StudyRecord } from '../demo/types.ts'
import type { MateRoom } from '../mates/mate-rooms.ts'
import type { IntimacyView, MateCard, MateRelation, MeResponse, OutfitView, ReportResponse, ResumeResponse, StartResponse, StudySettlement } from '../../shared/api/types.ts'
import { ApiError } from '../../shared/api/client.ts'
import { mateProfileByName } from '../mates/catalog.ts'
import { episodeFromCode } from '../mates/mate-worlds.ts'
import { parseWorldIntro, type WorldIntro } from '../mates/world-intro.ts'
import { MAX_CALL_TAPS } from '../mates/call-tap-count.ts'
import { closingAudioUrl } from '../mates/closing-audio.ts'
import type { AllowlistOptions } from '../mate-render/mate-source.ts'

export function id(value: unknown): string {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) throw new ApiError('서버 식별자를 확인하지 못했어요.', 502)
  return String(value)
}
export function numericId(value: string): number {
  if (!/^\d+$/.test(value)) throw new ApiError('잘못된 식별자예요.', 400)
  const result = Number(value)
  id(result)
  return result
}
export function timestamp(value: string | undefined): number {
  const result = value ? Date.parse(value) : NaN
  if (!Number.isFinite(result)) throw new ApiError('서버 시간을 확인하지 못했어요.', 502)
  return result
}
export function seconds(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new ApiError('서버의 연결 시간을 확인하지 못했어요.', 502)
  return value
}
const optionalSeconds = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0
export function emptyState(): DemoState {
  return {
    version: 1, profile: { name: '', loggedIn: false, onboarded: false, avatar: { hair: 0, outfit: 0, appearance: 0, background: 0 } },
    firstVisit: true, affection: {}, credits: 0, ledger: [], pass: null,
    cameraChecked: false, cameraEnabled: false, examPromptedRooms: [], records: [], activeSession: null,
    latestRecordId: null, memories: [], messages: [], gifts: [], chatUsage: { day: '', used: 0 }, savedRooms: [],
  }
}
export function profile(me: MeResponse, previous = emptyState().profile) {
  id(me.userId)
  if (!me.nickname || typeof me.onboardingRequired !== 'boolean') throw new ApiError('프로필 응답을 확인하지 못했어요.', 502)
  // Sent by GET /me since 2026-12-02 (#402); fall back to the locally chosen id when absent.
  const avatarId = typeof me.avatarId === 'number' && Number.isSafeInteger(me.avatarId) && me.avatarId > 0
    ? me.avatarId
    : previous.avatarId
  return { ...previous, userId: me.userId, name: me.nickname, avatarId, loggedIn: true, onboarded: !me.onboardingRequired, profileImage: me.profileImage ?? undefined }
}

/** The display name of a server mate (front-end catalogue name when mapped, e.g. 서진 → 서도현). */
export function mateName(name: string | undefined) {
  return mateProfileByName(name)?.name ?? name ?? ''
}

/**
 * 11 `mates[]` card as the app's one-mate room. The app keys rooms and characters by id; since 11-25 both are the
 * mate id (mate id = character id), so `room.id === characters[0].id === String(mate.id)`.
 */
export function mateRoom(card: MateCard): MateRoom {
  const mateId = id(card.id)
  if (!card.name) throw new ApiError('메이트 정보를 확인하지 못했어요.', 502)
  const name = mateName(card.name)
  return {
    id: mateId, serverRoom: true, name, coverUrl: card.cardImageUrl ?? undefined,
    description: card.oneLiner ?? '', introduction: '', contentStatus: card.comingSoon ? 'coming-soon' : 'preview',
    characters: [{
      id: mateId, name, avatarUrl: card.cardImageUrl ?? undefined, artworkId: mateProfileByName(card.name)?.id,
      description: (card.hashtags ?? []).join(' · '), serverCharacter: true,
    }],
  }
}

/**
 * 17's last heartbeat totals. The server always sends all four (0 before any heartbeat), so a missing, non-numeric or
 * negative value, or totals that break `present ≤ cameraOn ≤ connected` / `pip ≤ connected`, is a malformed response
 * (502), never silently repaired: continuing from wrong totals would make the next heartbeat or end fail (400).
 */
export function resumeTotals(dto: ResumeResponse, connected: number) {
  const value = (input: unknown) => {
    if (typeof input !== 'number' || !Number.isFinite(input) || input < 0) throw new ApiError('연결 응답을 확인하지 못했어요.', 502)
    return input
  }
  const presentSeconds = value(dto.presentSeconds)
  const cameraOnSeconds = value(dto.cameraOnSeconds)
  const pipSeconds = value(dto.pipSeconds)
  if (presentSeconds > cameraOnSeconds || cameraOnSeconds > connected || pipSeconds > connected) {
    throw new ApiError('연결 응답의 시간 기록을 확인하지 못했어요.', 502)
  }
  return { presentSeconds, cameraOnSeconds, pipSeconds }
}

/** 16 start / 17 resume → the running connection. `id` is the connection id; room and character are the mate id. */
export function session(dto: StartResponse | ResumeResponse, now = Date.now()): ActiveSession {
  if (!dto.mate) throw new ApiError('연결 응답을 확인하지 못했어요.', 502)
  const mateId = id(dto.mate.id)
  const offset = timestamp(dto.serverTime) - now
  const start = 'startedAt' in dto && dto.startedAt !== undefined ? timestamp(dto.startedAt) - offset : undefined
  // 17: time while disconnected does not count, so the connection continues from the last heartbeat total.
  const connected = start === undefined ? seconds((dto as ResumeResponse).connectedSeconds) : Math.max(0, (now - start) / 1000)
  const active: ActiveSession = {
    id: id(dto.connectionId), roomId: mateId, characterIds: [mateId], serverSession: true, serverOffsetMs: offset,
    tier: 'basic', paidCredits: 0, phase: 'study', elapsedMs: connected * 1000, runningSince: now,
    studySeconds: connected,
    startedAt: start ?? now - connected * 1000,
    camera: false, focus: { observedMs: 0, focusedMs: 0, returns: 0 },
    presenceKnown: true,
  }
  if (start === undefined) active.initialTotals = resumeTotals(dto as ResumeResponse, connected)
  return active
}

/**
 * 22 · 23 `tapCount`: a whole number ≥ 0 (the server answers 0 for none), else undefined — an older server's missing field or
 * a malformed one is not a count (the record then falls back to this tab's own, call-tap-count.ts), never an error.
 */
export function reportTapCount(dto: Pick<ReportResponse, 'tapCount'> | undefined): number | undefined {
  const value = dto?.tapCount
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined
}

/**
 * 22 · 23 `closingLineAudioUrl`: the closing line's pre-made voice when it is a URL the page may play (an mp3 on this origin,
 * the API origin or the configured asset storage over https, closing-audio.ts), else undefined: null, missing (an older
 * server) or not allowed is a record without a voice, never an error.
 */
export function reportClosingLineAudioUrl(dto: Pick<ReportResponse, 'closingLineAudioUrl'> | undefined, options: AllowlistOptions = {}): string | undefined {
  return closingAudioUrl(dto?.closingLineAudioUrl, options)
}

/**
 * 17 `tapCount`: the strokes counted so far (the largest 21 · 22 total, 0 for none) — a whole number from 0 to 100,000, else
 * undefined (an older server's missing field, a negative, fractional, too large or non-numeric value is ignored, never an
 * error). The call continues counting from it (call-tap-count.ts `adoptServerCallTaps`).
 */
export function resumeTapCount(dto: Pick<ResumeResponse, 'tapCount'> | undefined): number | undefined {
  const value = dto?.tapCount
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= MAX_CALL_TAPS ? value : undefined
}

/**
 * 22 · 23 `firstMeet`: true only when the server said exactly true (the first connection with this mate; false for a cancelled
 * one). Missing (an older server), false or any other value is false: the record is then what it was without the field.
 */
export function reportFirstMeet(dto: Pick<ReportResponse, 'firstMeet'> | undefined): boolean {
  return dto?.firstMeet === true
}

/** 22 · 23 → a connection record. */
export function report(dto: ReportResponse): StudyRecord {
  if (!dto.mate) throw new ApiError('연결 기록의 메이트 정보를 확인하지 못했어요.', 502)
  const mateId = id(dto.mate.id)
  const name = mateName(dto.mate.name)
  return {
    id: id(dto.connectionId), roomId: mateId, characterIds: [mateId], tier: 'basic',
    roomName: name, characterName: name, serverReport: dto,
    startedAt: timestamp(dto.startedAt), endedAt: timestamp(dto.endedAt),
    studySeconds: seconds(dto.connectedSeconds), focusSeconds: seconds(dto.presentSeconds), awaySeconds: optionalSeconds(dto.awaySeconds),
    observedSeconds: undefined, returns: optionalSeconds(dto.returnCount),
    completed: false, automatic: dto.endType !== undefined && dto.endType !== 'NORMAL',
  }
}

type ConnectionVisuals = Pick<StartResponse, 'background' | 'backgrounds' | 'episode' | 'outfit'> | null | undefined

/**
 * The connection's background image: 16 · 17 `background` (a code) found among `backgrounds[]`. Since 11-29 it is the
 * episode's and stays for the whole connection (20 · 28 `background` is null for such a mate and is not read). None:
 * no code, no match or no usable image (an older server, the mock without one) — the screen keeps its usual room.
 */
export function connectionBackground(dto: ConnectionVisuals) {
  const code = typeof dto?.background === 'string' ? dto.background : ''
  if (!code || !Array.isArray(dto?.backgrounds)) return undefined
  const url = dto.backgrounds.find(value => value?.code === code)?.imageUrl
  return typeof url === 'string' && url.trim() ? url.trim() : undefined
}

/** The background's own name (`backgrounds[].name`), e.g. for a world chip without 50's content. */
export function connectionBackgroundName(dto: ConnectionVisuals) {
  const code = typeof dto?.background === 'string' ? dto.background : ''
  if (!code || !Array.isArray(dto?.backgrounds)) return undefined
  const name = dto.backgrounds.find(value => value?.code === code)?.name
  return typeof name === 'string' && name.trim() ? name.trim() : undefined
}

/** The episode the server picked for this connection (16 · 17 `episode`, `EP01` → 1); null when absent or unreadable. */
export function connectionEpisode(dto: ConnectionVisuals): number | null {
  return episodeFromCode(dto?.episode)
}

/**
 * 16 `intro` (requested 2026-12-03, not on the server yet): the scene's narration, sent only on the first connection of
 * this mate in this scene. Null when absent (17, an older server) or malformed: no narration then (world-intro.ts).
 */
export function connectionIntro(dto: object | null | undefined): WorldIntro | null {
  return dto && typeof dto === 'object' && 'intro' in dto ? parseWorldIntro((dto as { intro?: unknown }).intro) : null
}

/**
 * What the mate wears in this connection (16 · 17 `outfit.code`; 22 · 23 once the backend sends it), for the v2 model's
 * `setOutfit`: a code, `null` for the model's default (`outfit: null`, or no usable code), or `undefined` when the
 * response has no `outfit` at all (an older server or the mock: leave the model as it is).
 */
export function connectionOutfitCode(dto: { outfit?: OutfitView | null } | null | undefined): string | null | undefined {
  if (!dto || !('outfit' in dto) || dto.outfit === undefined) return undefined
  const code = dto.outfit && typeof dto.outfit === 'object' ? dto.outfit.code : undefined
  return typeof code === 'string' && code.trim() ? code.trim() : null
}

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

/**
 * The record screens' settlement view of 22 · 23 `relation` (IntimacyView) or 37 `relation`. `stageProgress` comes as
 * 0–100 and is returned as 0–1.
 */
export function settlement(relation: IntimacyView | MateRelation | null | undefined): StudySettlement | undefined {
  if (!relation) return undefined
  const intimacy = relation as IntimacyView
  const stage = 'stageAfter' in relation ? intimacy.stageAfter : (relation as MateRelation).stage
  const view: StudySettlement = {}
  if (finite(stage)) view.stage = stage
  if (relation.stageName) view.stageName = relation.stageName
  if ('nextStageName' in relation && relation.nextStageName) view.nextStageName = relation.nextStageName
  if (finite(relation.nextStageSeconds)) view.nextLevelSeconds = relation.nextStageSeconds
  if (finite(relation.stageProgress)) view.stageProgress = Math.max(0, Math.min(1, relation.stageProgress / 100))
  if (typeof intimacy.stageUp === 'boolean') view.levelUp = intimacy.stageUp
  return view
}
export function reportSettlement(dto: ReportResponse | undefined) {
  return settlement(dto?.relation)
}
