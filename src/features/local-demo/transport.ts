import { mateArtwork } from '../mates/artwork'
import { sampleMateWorlds } from '../mates/mate-world-samples'
import { AFFINITY_STAGES } from '../mates/affinity-stages'
import { localWorldIntro } from './world-intros'
import { businessDay, nextSeoulMidnight } from '../../shared/lib/format'
import { mateLine } from '../mates/mate-lines'
import { BRAND_MATE_ID, byMate } from '../mates/mate-registry'
import { localAvatarFigure, localAvatarImage, localAvatarItems, resolveLocalAvatarThumbnails } from './local-avatars'
import terms from '../auth/data/legal/terms.md?raw'
import privacy from '../auth/data/legal/privacy.md?raw'

/**
 * `GET /terms` like the server since 2026-11-29: three required terms (SERVICE, PRIVACY, PRIVACY_COLLECTION) and one
 * optional (MARKETING). The two new bodies are short local examples, not legal text.
 */
export const LOCAL_TERMS = [
  { termVersionId: 990501, code: 'SERVICE', name: '이용약관', required: true, content: terms },
  { termVersionId: 990502, code: 'PRIVACY', name: '개인정보 처리방침', required: true, content: privacy },
  { termVersionId: 990503, code: 'PRIVACY_COLLECTION', name: '개인정보 수집 및 이용 동의', required: true, content: '### 로컬 mock 예시\n\n개발 서버에서만 보이는 예시 본문이에요. 실제 문서는 서버가 내려주는 `PRIVACY_COLLECTION` 본문이에요.\n\n- 수집 항목: 이메일, 닉네임, 생년월일\n- 이용 목적: 회원 식별과 서비스 제공\n- 보유 기간: 회원 탈퇴 시까지' },
  { termVersionId: 990504, code: 'MARKETING', name: '마케팅 정보 수신 동의', required: false, content: '### 로컬 mock 예시\n\n개발 서버에서만 보이는 예시 본문이에요. 새 소식과 이벤트 안내를 받을지 고를 수 있어요(선택).' },
] as const

/** The proposed 22 consents: one term's record in the response shape (`GET /me/consents`, `PUT /me/consents/{code}`). */
function consentItem(store: LocalBetaStore, term: (typeof LOCAL_TERMS)[number]) {
  const record = store.consent(term.code, term.termVersionId)
  return { code: term.code, termVersionId: record.termVersionId ?? term.termVersionId, name: term.name, required: term.required, agreed: term.required ? true : record.agreed,
    agreedAt: record.agreed && record.at ? new Date(record.at).toISOString() : null, withdrawnAt: record.withdrawnAt ? new Date(record.withdrawnAt).toISOString() : null, latestTermVersionId: term.termVersionId }
}
/** What a sign-up agreed to, from its `agreedTermVersionIds`. */
const signupConsents = (ids: unknown) => LOCAL_TERMS.map(term => ({ code: term.code, termVersionId: term.termVersionId, agreed: Array.isArray(ids) && ids.includes(term.termVersionId) }))

/** Sign-up (4 email, 49 Kakao) needs every required term's version id among `agreedTermVersionIds` (else 400 TERMS_REQUIRED). */
function requiredTermsAgreed(ids: unknown): boolean {
  return Array.isArray(ids) && LOCAL_TERMS.filter(term => term.required).every(term => ids.includes(term.termVersionId))
}
import { LOCAL_AFFINITY, LOCAL_FRIEND_NAMES, LOCAL_MATES, type LocalBetaStore, type LocalMate } from './store'
import { LOCAL_V2_MODELS } from './local-asset-urls'
import { LOCAL_VOICE_TONE_MP3, localVoicePieces } from './voice-tone'
import type {
  BackgroundView, ChatMessage, ConnectionTotals, CreditTransaction, EndType, EpisodeItem, EpisodesResponse, MateCard, MateDetailResponse, MyMate,
  ConnectionListResponse, OutfitView, RecordsResponse, UserSettings,
} from '../../shared/api/types'

/**
 * Scripted local reactions in the shape the backend sends: the expression is the v2 model's Korean label
 * (`live2d_expressions.name`), mirroring the backend seed table (reactions.default.json v3). Lines are local copy.
 * Keys are API 18 types (`AWAY` · `RETURN` · `IDLE_TALK`; `PRESENT` has no reaction).
 */
/** Each mate's persona lines (registry `lines`) on the closest model expressions (`local.reactionFaces`); never another mate's lines. */
const LOCAL_REACTIONS: Record<string, Record<string, { expression: string; line: string }>> = byMate(({ lines, local: { reactionFaces } }) => ({
  AWAY: { expression: reactionFaces.AWAY, line: lines.away },
  RETURN: { expression: reactionFaces.RETURN, line: lines.back },
  IDLE_TALK: { expression: reactionFaces.IDLE_TALK, line: lines.quiet },
}))
/**
 * 20 · 28 `lines` (2026-12-01): each sentence of the scripted reply on its own model face (registry `local.replyFaces`;
 * the first is the reply's face).
 */
const LOCAL_REPLY_LINE_FACES: Record<string, readonly string[]> = byMate(({ local }) => local.replyFaces)
const LOCAL_REPLY_EXPRESSIONS: Record<string, { name: string }> = byMate(({ local }) => ({ name: local.replyFaces[0] }))
/** A reply cut into sentences as the server does (joined with one space they are the reply again). */
export function localReplySentences(text: string) {
  return text.match(/\S.*?[.!?](?=\s|$)|\S.*\S|\S/g) ?? [text]
}
/**
 * The scripted reply's `lines`: a sentence each with its face, or — a resend — the whole reply on one line with no face
 * (as the server). A face past the script keeps the one before (null).
 */
export function localReplyLines(mateId: string, content: string, resend: boolean) {
  if (resend) return [{ content, emotion: null, expression: null }]
  const faces = LOCAL_REPLY_LINE_FACES[mateId] ?? LOCAL_REPLY_LINE_FACES[BRAND_MATE_ID]!
  return localReplySentences(content).map((sentence, index) => {
    const face = faces[index] ?? null
    return { content: sentence, emotion: face, expression: face ? { name: face, file: null } : null }
  })
}
const EVENT_TYPES = new Set(['PRESENT', 'AWAY', 'RETURN', 'IDLE_TALK'])
const END_TYPES = new Set<EndType>(['NORMAL', 'AUTO_AWAY', 'MINOR_LIMIT', 'CANCELLED'])
const DEFAULT_SETTINGS: Required<UserSettings> = { talkFrequency: 'SOMETIMES', voiceEnabled: true, voiceVolume: 70, voiceSpeed: 'NORMAL', pipBubble: true, defaultMode: 'BASIC', pipSize: 'M' }
const SETTING_VALUES: Record<keyof UserSettings, (value: unknown) => boolean> = {
  talkFrequency: value => ['QUIET', 'SOMETIMES', 'OFTEN'].includes(value as string),
  voiceEnabled: value => typeof value === 'boolean',
  voiceVolume: value => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 100,
  voiceSpeed: value => ['SLOW', 'NORMAL', 'FAST'].includes(value as string),
  pipBubble: value => typeof value === 'boolean',
  defaultMode: value => ['BASIC', 'ADVANCED'].includes(value as string),
  pipSize: value => ['S', 'M', 'L'].includes(value as string),
}
const ENTRY_TYPES = { attendance: 'ATTENDANCE', invite: 'INVITE', use: 'USE', expiration: 'EXPIRE', refund: 'REFUND' } as const
const integer = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0

/** API 21 · 22 checks: `0 ≤ present ≤ cameraOn ≤ connected ≤ elapsed`, `0 ≤ pip ≤ connected`. */
export function validConnectionTotals(body: Record<string, unknown>, elapsedSeconds: number): body is ConnectionTotals & Record<string, unknown> {
  const { connectedSeconds, presentSeconds, cameraOnSeconds, pipSeconds } = body
  return integer(connectedSeconds) && integer(presentSeconds) && integer(cameraOnSeconds) && integer(pipSeconds) &&
    presentSeconds <= cameraOnSeconds && cameraOnSeconds <= connectedSeconds && connectedSeconds <= Math.ceil(elapsedSeconds) + 1 && pipSeconds <= connectedSeconds
}

/** API 21 · 22 `tapCount` (optional): a whole number 0 … 100,000; undefined when absent, null when malformed. */
export function validTapCount(body: Record<string, unknown>): number | undefined | null {
  if (body.tapCount === undefined || body.tapCount === null) return undefined
  return integer(body.tapCount) && body.tapCount <= 100_000 ? body.tapCount : null
}

/** The local mock server: the 11-25 paths, bodies, responses and error codes, so mock and server modes share one code path. */
export function createLocalTransport(store: LocalBetaStore, original: typeof fetch, origin: string): typeof fetch {
  const failures = new Set<string>()
  const eventTypes = new Map<number, string>()
  const settings: Required<UserSettings> = { ...DEFAULT_SETTINGS }
  let nextEventId = Date.now()
  const image = () => localAvatarImage(store.data.avatarId)
  /** 43's list for this tab (newest first, higher ids newer): a few fresh ones, then enough older ones for a second page. */
  const notifications = localNotifications(Date.now())
  /** 40 · 41 for this tab: the ratings 32 reads back, the replies already reported. */
  const ratings = new Map<string, 'UP' | 'DOWN'>()
  const reported = new Set<string>()
  /** 32 `messageId`s of this tab's lines (the server's own ids), and the ones 55 already deleted (a second delete is 204 too). */
  const messageIds = new Map<string, number>()
  const deletedIds = new Set<number>()
  const messageIdOf = (id: string) => { let value = messageIds.get(id); if (value === undefined) { value = 5000 + messageIds.size; messageIds.set(id, value) } return value }
  /** Kakao sign-up tickets already spent in this tab (they are single use). */
  const usedSignupTokens = new Set<string>()
  /** 기본 모드 `requestId`s answered on this page load (QA `capsule-local-chat-limit`). */
  const basicRequests = new Set<string>()
  /**
   * QA (session storage, development only): `capsule-local-coming-soon` = a mate's catalogue id (e.g. `dohyun`) makes that
   * mate coming soon (11 · 31 `comingSoon`, 16 refuses it, 46 accepts the alert, 48 leaves it out);
   * `capsule-local-beta-full` = `1` makes a new signup (4) and Kakao (6 and its sign-up step) answer 403 `BETA_FULL`;
   * `capsule-local-kakao-signup` = `expired` | `invalid` | `terms` makes the Kakao sign-up step answer 401
   * `SIGNUP_TOKEN_EXPIRED` (and its ticket last 1 s) | 401 `SIGNUP_TOKEN_INVALID` | 400 `TERMS_NOT_AGREED`;
   * `capsule-local-chat-limit` = N makes the (N+1)-th 기본 모드 reply of this page load answer 429 `DAILY_CHAT_LIMIT`
   * (`0`: the first one; 고급 모드 and a resend of a counted `requestId` are never refused; `detail.resetAt` = the next 00:00 KST);
   * `capsule-local-notifications` = `empty` | `error` empties 43 or makes it fail; `capsule-local-chat-delay` (ms) slows
   * 32 and `capsule-local-chat-fail` (N) fails its next N reads; `capsule-local-records-delay` (ms) slows 38;
   * `capsule-local-reply-delay` (ms) holds a reply's `done` back (a reply on its way, for the chat's 「대화 초기화」);
   * `capsule-local-reset-conflict` = `1` makes 47 answer 409 `CONNECTION_IN_PROGRESS` while that mate is connected (an older server);
   * `capsule-local-episode-locked` = `1` makes 51 answer 409 `EPISODE_LOCKED` to every pick;
   * `capsule-local-episode-contract` = `old` answers 50 · 51 as today's server: `selectable` true only once all five are
   * open (no per-episode value) and 51 409 `EPISODE_LOCKED` before that;
   * `capsule-local-intro` = `off` leaves 16 `intro` out (an older server: no narration);
   * `capsule-local-stage-up` = a stage (e.g. `4`) makes the next 21 of a connection answer `stageUp` to that stage, once,
   * and its 22 settle it (`relation.stageUp`): a stage-up during a call.
   */
  const qa = (key: string) => { try { return globalThis.sessionStorage?.getItem(key) ?? null } catch { return null } }
  const comingSoon = (mate: LocalMate) => qa('capsule-local-coming-soon') === mate.mateId
  const card = (mate: LocalMate): MateCard => ({ id: mate.characterId, name: mate.name, oneLiner: null, ageRating: 'ALL', hashtags: [],
    cardImageUrl: mateArtwork(mate.mateId)?.card ?? null, comingSoon: comingSoon(mate) })
  const figure = (mate: LocalMate) => ({ id: mate.characterId, name: mate.name, profileImageUrl: mateArtwork(mate.mateId)?.card,
    // v2 (Aliving2D) model; the server sends `format: ALIVING2D_V2`.
    ...LOCAL_V2_MODELS[mate.mateId], format: 'ALIVING2D_V2' })
  /**
   * QA: `sessionStorage['capsule-local-minor-seconds'] = '600'` makes the account under 19 with that many seconds left
   * today when the connection starts (API 16 · 17 · 21 `minorRemainingSeconds`); unset, an adult (null).
   */
  const minorRemaining = () => {
    let raw: string | null = null
    try { raw = globalThis.sessionStorage?.getItem('capsule-local-minor-seconds') ?? null } catch { /* Storage blocked. */ }
    const total = raw === null ? NaN : Number(raw)
    if (!Number.isFinite(total)) return null
    const active = store.data.active
    return Math.max(0, Math.floor(total - (active ? (Date.now() - active.startedAt) / 1000 : 0)))
  }
  /**
   * 50 by the server's rules (2026-11-29): the mate's five scenes from the planning examples (mate-world-samples.ts;
   * this whole module is development only), each with its background and outfit; EP.N opens at the stage N once met.
   * `current` is the scene 51 picked while it is open, else the newest open one; `selectable` (requested 2026-12-03):
   * each open scene's own `selectable` true and the response's true once a scene is open (51 takes any open one); QA
   * `capsule-local-episode-contract` = `old`: today's server (the response's only, true once all five are open).
   * QA: `sessionStorage['capsule-local-episode'] = 'EP01'` makes that
   * one current when it is open and nothing was picked; `capsule-local-outfit` = a code replaces every outfit code (e.g.
   * the local 채린 model's label `네이비 가디건`, to see `setOutfit` work).
   */
  const episodes = (mate: LocalMate): EpisodesResponse => {
    const met = store.data.records.some(record => record.characterIds[0] === String(mate.characterId)) || store.data.active?.characterId === mate.characterId
    const stage = met ? LOCAL_AFFINITY.stage : 1
    const outfitCode = qa('capsule-local-outfit')
    const items: EpisodeItem[] = sampleMateWorlds(mate.mateId, { outfit: mateArtwork(mate.mateId)?.full }).map(world => {
      const code = `EP${String(world.episode).padStart(2, '0')}`
      const unlocked = met && world.episode <= stage
      return {
        code, title: world.title ?? null, unlockStage: world.episode, unlocked, place: world.place ?? null, summary: world.summary ?? null,
        ...(oldContract() ? {} : { selectable: unlocked }),
        sampleLine: world.sampleLine ?? null,
        background: world.backgroundUrl ? { code: `${mate.mateId.toUpperCase()}_${code}`, name: world.place, imageUrl: world.backgroundUrl } : null,
        outfit: world.outfit ? { code: outfitCode || `${mate.mateId.toUpperCase()}_${code}_OUTFIT`, name: world.outfit, imageUrl: world.outfitPreviewUrl ?? null } : null,
        unlockedAt: unlocked ? new Date(Date.now() - (stage - world.episode + 1) * 3 * 86_400_000).toISOString() : null,
      }
    })
    const open = items.filter(item => item.unlocked)
    const picked = store.data.episodePicks?.[String(mate.characterId)]
    const wanted = qa('capsule-local-episode')?.trim().toUpperCase()
    const current = open.find(item => item.code === picked)?.code ?? open.find(item => item.code === wanted)?.code ?? open.at(-1)?.code ?? items[0]?.code ?? null
    return { current, selectable: oldContract() ? open.length === items.length && items.length > 0 : open.length > 0, stage, episodes: items }
  }
  /** QA `capsule-local-episode-contract` = `old`: 50 · 51 as today's server (picking only once every scene is open). */
  const oldContract = () => qa('capsule-local-episode-contract') === 'old'
  /**
   * 51 `PUT /mates/{id}/episode` `{ code }` as requested (2026-12-03): any open scene is picked for the next connection;
   * a locked one is 409 `EPISODE_LOCKED` (QA `capsule-local-episode-locked` = `1`: every pick, as today's server before
   * all five are open), an unknown code 404 `EPISODE_NOT_FOUND`. Answers 50's shape.
   */
  const pickEpisode = (mate: LocalMate, code: unknown): { status: number; code?: string; data?: EpisodesResponse } => {
    if (typeof code !== 'string' || !code.trim()) return { status: 400, code: 'INVALID_REQUEST' }
    const item = episodes(mate).episodes?.find(value => value.code === code.trim().toUpperCase())
    if (!item) return { status: 404, code: 'EPISODE_NOT_FOUND' }
    if (!item.unlocked || qa('capsule-local-episode-locked') === '1' || (oldContract() && !episodes(mate).selectable)) return { status: 409, code: 'EPISODE_LOCKED' }
    store.data.episodePicks = { ...store.data.episodePicks, [String(mate.characterId)]: item.code! }
    store.changed()
    return { status: 200, data: episodes(mate) }
  }
  /**
   * 16 `intro` (requested 2026-12-03; the name is provisional): the scene's narration on the first connection of this
   * mate in this scene only (then remembered), paragraphs split by a blank line; null otherwise. 17 never sends it.
   */
  const firstIntro = (mate: LocalMate, episode: string | undefined) => {
    const text = localWorldIntro(mate.mateId, episode)
    if (!text || !episode || qa('capsule-local-intro') === 'off') return null
    const key = `${mate.characterId}:${episode}`
    if (store.data.introsSeen?.includes(key)) return null
    store.data.introsSeen = [...(store.data.introsSeen ?? []), key]
    return { text }
  }
  /** 16 · 17 scene fields: the episode kept on the connection, its background (among the mate's) and outfit. */
  const scene = (mate: LocalMate, episode: string | undefined) => {
    const list = episodes(mate).episodes ?? []
    const item = list.find(value => value.code === episode)
    const backgrounds: BackgroundView[] = list.flatMap(value => value.background?.code && value.background.imageUrl
      ? [{ code: value.background.code, name: value.background.name, imageUrl: value.background.imageUrl }] : [])
    const outfit: OutfitView | null = item?.outfit?.code ? { code: item.outfit.code, name: item.outfit.name, imageUrl: item.outfit.imageUrl } : null
    return { backgrounds, background: item?.background?.code ?? null, episode: item?.code ?? null, outfit }
  }
  const figures = () => {
    const mate = store.activeMate()
    return { connectionId: store.data.active!.id, mate: figure(mate), avatar: localAvatarFigure(store.data.avatarId),
      me: { nickname: store.data.nickname, honorific: null, profileImageUrl: image() },
      serverTime: new Date().toISOString(), minorRemainingSeconds: minorRemaining(), ...scene(mate, store.data.active!.episode) }
  }
  const detail = (mate: LocalMate): MateDetailResponse => ({
    id: mate.characterId, name: mate.name, oneLiner: null, ageRating: 'ALL', hashtags: [], illustrationUrl: mateArtwork(mate.mateId)?.hero ?? null,
    voiceSampleUrl: null, world: null, myRole: null, intro: null, model: { ...LOCAL_V2_MODELS[mate.mateId], format: 'ALIVING2D_V2' },
    comingSoon: comingSoon(mate), hasConversation: store.data.messages.some(message => message.characterId === String(mate.characterId)),
  })
  const myMates = (): MyMate[] => LOCAL_MATES.flatMap(mate => {
    const records = store.data.records.filter(record => record.characterIds[0] === String(mate.characterId)).sort((a, b) => b.endedAt - a.endedAt)
    if (!records.length) return []
    // Like the server since 2026-12-01: connections under a minute are not counted or listed, but their time is in the sums.
    const counted = records.filter(record => record.studySeconds >= 60)
    return [{ id: mate.characterId, name: mate.name, cardImageUrl: mateArtwork(mate.mateId)?.card ?? null,
      firstMetAt: new Date(Math.min(...records.map(record => record.startedAt))).toISOString(),
      lastConnectedAt: new Date(records[0]!.startedAt).toISOString(), connectionCount: counted.length,
      totalPresentSeconds: records.reduce((sum, record) => sum + record.focusSeconds, 0),
      totalConnectedSeconds: records.reduce((sum, record) => sum + record.studySeconds, 0),
      relation: { stage: LOCAL_AFFINITY.stage, stageName: LOCAL_AFFINITY.stageName, nextStageName: LOCAL_AFFINITY.nextStageName,
        nextStageSeconds: LOCAL_AFFINITY.nextLevelSeconds, stageProgress: Math.round(LOCAL_AFFINITY.stageSeconds / LOCAL_AFFINITY.stageTargetSeconds * 100) },
      unlocks: [],
      recent: counted.slice(0, 5).map(record => ({ connectionId: Number(record.id), endedAt: new Date(record.endedAt).toISOString(), presentSeconds: record.focusSeconds, connectedSeconds: record.studySeconds })),
    }]
  })
  /**
   * 38 by the server's rules: a connection counts on the day it started, a day running from midnight Seoul time; WEEK is
   * Monday–Sunday, YEAR has month buckets (`YYYY-MM`); every bucket of the range, empty ones at 0; the newest five.
   * Since 2026-12-01 only connections of a minute or more are counted (`connectionCount` of the sums, the mates and every
   * bucket; `connectedDays`; `recent`), while the time sums keep the shorter ones too.
   */
  const records = (range: string, dateText: string | null, mateId: number | null): RecordsResponse => {
    const DAY = 86_400_000
    const day = (time: number) => businessDay(time)
    const base = dateText && /^\d{4}-\d{2}-\d{2}$/.test(dateText) ? dateText : day(Date.now())
    const [y, m, d] = base.split('-').map(Number) as [number, number, number]
    const utc = (year: number, month: number, date: number) => new Date(Date.UTC(year, month - 1, date)).toISOString().slice(0, 10)
    const weekday = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7
    const from = range === 'WEEK' ? utc(y, m, d - weekday) : range === 'MONTH' ? utc(y, m, 1) : utc(y, 1, 1)
    const to = range === 'WEEK' ? utc(y, m, d - weekday + 6) : range === 'MONTH' ? utc(y, m + 1, 0) : utc(y, 12, 31)
    const inRange = store.data.records.filter(record => day(record.startedAt) >= from && day(record.startedAt) <= to &&
      (mateId === null || record.characterIds[0] === String(mateId))).sort((a, b) => b.endedAt - a.endedAt)
    const keyOf = (time: number) => range === 'YEAR' ? day(time).slice(0, 7) : day(time)
    const keys: string[] = []
    if (range === 'YEAR') for (let month = 1; month <= 12; month++) keys.push(`${y}-${String(month).padStart(2, '0')}`)
    else for (let time = Date.parse(`${from}T00:00:00Z`); time <= Date.parse(`${to}T00:00:00Z`); time += DAY) keys.push(new Date(time).toISOString().slice(0, 10))
    const sum = (list: typeof inRange, key: 'focusSeconds' | 'studySeconds') => list.reduce((total, record) => total + record[key], 0)
    const counted = inRange.filter(record => record.studySeconds >= 60)
    return {
      from, to, totalPresentSeconds: sum(inRange, 'focusSeconds'), totalConnectedSeconds: sum(inRange, 'studySeconds'),
      connectedDays: new Set(counted.map(record => day(record.startedAt))).size, connectionCount: counted.length,
      buckets: keys.map(key => { const list = inRange.filter(record => keyOf(record.startedAt) === key); return { key, presentSeconds: sum(list, 'focusSeconds'), connectedSeconds: sum(list, 'studySeconds'), connectionCount: list.filter(record => record.studySeconds >= 60).length } }),
      mates: LOCAL_MATES.flatMap(mate => { const list = inRange.filter(record => record.characterIds[0] === String(mate.characterId)); return list.length ? [{ mateId: mate.characterId, name: mate.name, presentSeconds: sum(list, 'focusSeconds'), connectedSeconds: sum(list, 'studySeconds'), connectionCount: list.filter(record => record.studySeconds >= 60).length, stage: LOCAL_AFFINITY.stage }] : [] }),
      recent: counted.slice(0, 5).map(record => ({ connectionId: Number(record.id), mateId: Number(record.characterIds[0]), mateName: record.characterName, endedAt: new Date(record.endedAt).toISOString(), presentSeconds: record.focusSeconds, connectedSeconds: record.studySeconds })),
    }
  }
  /**
   * 54 by the server's rules (2026-12-01): ended connections of a minute or more, newest start first; `mateId`, `date`
   * (a day from midnight Seoul) or `from`·`to`, `cursor` (opaque: the start and id of the page's last item), `size` 1–50
   * (default 20). Null for a malformed query (400).
   */
  const connectionList = (params: URLSearchParams): ConnectionListResponse | null => {
    const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/
    const mateId = params.get('mateId'), date = params.get('date'), from = params.get('from'), to = params.get('to'), cursor = params.get('cursor')
    const size = Number(params.get('size') ?? 20)
    if ((mateId !== null && !/^\d+$/.test(mateId)) || [date, from, to].some(value => value !== null && !DAY_KEY.test(value)) ||
      !Number.isInteger(size) || size < 1 || size > 50 || (cursor !== null && !/^\d+_\d+$/.test(cursor))) return null
    const day = (time: number) => businessDay(time)
    const now = Date.now()
    const order = (record: { startedAt: number; id: string }) => [record.startedAt, Number(record.id)] as const
    const [cursorStart, cursorId] = cursor ? cursor.split('_').map(Number) as [number, number] : [Infinity, Infinity]
    const matching = store.data.records
      .filter(record => record.endedAt <= now && record.studySeconds >= 60 &&
        (mateId === null || record.characterIds[0] === mateId) &&
        (date === null || day(record.startedAt) === date) && (from === null || day(record.startedAt) >= from) && (to === null || day(record.startedAt) <= to))
      .sort((a, b) => b.startedAt - a.startedAt || Number(b.id) - Number(a.id))
      .filter(record => { const [start, id] = order(record); return start < cursorStart || (start === cursorStart && id < cursorId) })
    const page = matching.slice(0, size)
    const last = page.at(-1)
    return {
      connections: page.map(record => ({ connectionId: Number(record.id), mateId: Number(record.characterIds[0]), mateName: record.characterName ?? null,
        startedAt: new Date(record.startedAt).toISOString(), endedAt: new Date(record.endedAt).toISOString(),
        connectedSeconds: record.studySeconds, presentSeconds: record.focusSeconds })),
      nextCursor: matching.length > size && last ? `${last.startedAt}_${last.id}` : null,
    }
  }
  return async (input, options) => {
    const url = new URL(input instanceof Request ? input.url : String(input), origin)
    const method = (options?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
    if (url.origin !== origin) throw new TypeError('로컬 더미 모드에서는 외부 요청을 실행하지 않아요.')
    if (!url.pathname.startsWith('/api/')) {
      if (method !== 'GET' && method !== 'HEAD') throw new TypeError('로컬 더미 모드에서는 외부 변경을 실행하지 않아요.')
      return original(input, options)
    }
    const path = url.pathname.replace(/^\/api\/backend/, '')
    const signal = options?.signal ?? (input instanceof Request ? input.signal : undefined)
    await new Promise<void>((resolve, reject) => {
      if (signal?.aborted) { reject(signal.reason); return }
      const abort = () => { clearTimeout(timer); reject(signal?.reason) }
      const timer = setTimeout(() => { signal?.removeEventListener('abort', abort); resolve() }, store.data.scenario === 'loading' ? 2500 : 120)
      signal?.addEventListener('abort', abort, { once: true })
    })
    const reply = (body: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(status >= 400 ? { success: false, ...body as object } : { success: true, data: body }), { status, headers: { 'content-type': 'application/json' } })
    const error = (code: string, status: number, detail: Record<string, unknown> = {}) => reply({ code, message: code, detail }, status)
    const faultKey = `${method}:${path.replace(/\/\d+/g, '/id')}`
    const canFail = path === '/home' || path === '/connections' && method === 'POST' || path.endsWith('/messages/stream') || /^\/connections\/\d+$/.test(path) || path === '/me' && method === 'PATCH'
    if (store.data.scenario === 'failure' && canFail && !failures.has(faultKey)) { failures.add(faultKey); return error('LOCAL_TEST_FAILURE', 503) }
    let body: Record<string, unknown> = {}
    try { body = JSON.parse(typeof options?.body === 'string' ? options.body : input instanceof Request ? await input.clone().text() : '{}') as Record<string, unknown> } catch { /* GET/empty body. */ }
    const deviceOk = typeof body.deviceHash === 'string' && body.deviceHash.length >= 1 && body.deviceHash.length <= 64

    // ── Public ──
    if (path === '/terms') return reply({ terms: LOCAL_TERMS })
    if (path === '/login-mates') return reply({ mates: LOCAL_MATES.filter(mate => !comingSoon(mate)).map(mate => ({ id: mate.characterId, name: mate.name, ageRating: 'ALL', cardImageUrl: mateArtwork(mate.mateId)?.card ?? null, model: { ...LOCAL_V2_MODELS[mate.mateId], format: 'ALIVING2D_V2' } })) })
    if (path === '/auth/refresh') return store.data.authenticated ? reply({ accessToken: 'local-beta-access' }) : error('UNAUTHORIZED', 401)
    if (path === '/auth/email/login') return reply(store.login())
    if (path === '/auth/social/KAKAO' && method === 'POST') {
      if (!deviceOk) return error('INVALID_REQUEST', 400)
      if (qa('capsule-local-beta-full') === '1') return error('BETA_FULL', 403)
      // Contract a′ (kakao-signup-contract.ts): a first-time Kakao user (here: a code starting with `new-`) gets no
      // account yet, only a short sign-up ticket. Any other code is a Kakao user who already has an account.
      if (typeof body.code === 'string' && body.code.startsWith('new-')) {
        const expiresInSeconds = qa('capsule-local-kakao-signup') === 'expired' ? 1 : 600
        return error('KAKAO_SIGNUP_REQUIRED', 403, { signupToken: `local-signup.${Date.now() + expiresInSeconds * 1000}.${crypto.randomUUID()}`, expiresInSeconds })
      }
      return reply({ ...store.login(), isNewUser: false })
    }
    if (path === '/auth/social/KAKAO/signup' && method === 'POST') {
      if (!deviceOk || typeof body.signupToken !== 'string' || !Array.isArray(body.agreedTermVersionIds)) return error('INVALID_REQUEST', 400)
      // The ticket carries its own expiry, so a refreshed consent screen can still use it; each one works once per tab.
      const [kind, expiry] = body.signupToken.split('.')
      const switched = qa('capsule-local-kakao-signup')
      if (switched === 'invalid' || kind !== 'local-signup' || usedSignupTokens.has(body.signupToken)) return error('SIGNUP_TOKEN_INVALID', 401)
      if (switched === 'expired' || !(Number(expiry) > Date.now())) return error('SIGNUP_TOKEN_EXPIRED', 401)
      if (switched === 'terms') return error('TERMS_NOT_AGREED', 400)
      if (!requiredTermsAgreed(body.agreedTermVersionIds)) return error('TERMS_REQUIRED', 400)
      if (qa('capsule-local-beta-full') === '1') return error('BETA_FULL', 403)
      usedSignupTokens.add(body.signupToken)
      const created = store.beginOnboarding()
      store.recordSignupConsents(signupConsents(body.agreedTermVersionIds))
      return reply({ ...created, isNewUser: true })
    }
    if (path === '/auth/email/signup' && method === 'POST' && qa('capsule-local-beta-full') === '1') return error('BETA_FULL', 403)
    if (path === '/auth/email/signup' && method === 'POST') {
      if (!deviceOk || typeof body.birthDate !== 'string' || typeof body.nickname !== 'string') return error('INVALID_REQUEST', 400)
      if (!requiredTermsAgreed(body.agreedTermVersionIds)) return error('TERMS_REQUIRED', 400)
      store.reset('empty')
      store.data.details.birthDate = body.birthDate
      store.profile(body.nickname)
      store.data.onboardingRequired = true
      store.data.loginType = 'EMAIL'
      store.recordSignupConsents(signupConsents(body.agreedTermVersionIds))
      return reply(store.login(), 201)
    }
    if (path === '/auth/email/verification') return reply({ expiresInSeconds: 300 }, 202)
    if (path === '/auth/email/verification/confirm') return String(body.code) === '123456' ? reply({ verificationToken: 'local-verification' }) : error('INVALID_CODE', 400, { remainingAttempts: 4 })
    if (path === '/auth/logout') { store.logout(); return reply(null, 204) }
    if (path === '/auth/password/reset-request') return reply(null, 202)
    if (path === '/auth/password/reset') return reply(null, 204)
    // 45: an email already on the list gets 204 again.
    if (path === '/beta/waitlist') return typeof body.email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim()) ? reply(null, 204) : error('INVALID_EMAIL', 400)
    const referralCheck = path.match(/^\/referrals\/([^/]+)$/)
    if (referralCheck && referralCheck[1] !== 'me' && method === 'GET') {
      const code = decodeURIComponent(referralCheck[1]!).trim().toUpperCase()
      // 39 does not check whose code it is for (own code: 36 refuses it with REFERRAL_SELF).
      if (code === store.data.invitation.code) return reply({ inviterNickname: store.data.nickname, rewardOnFirstConnection: 1000 })
      return code === 'FRIEND1000' || code === 'CAPSULE2026' ? reply({ inviterNickname: '민수', rewardOnFirstConnection: 1000 }) : error('REFERRAL_CODE_NOT_FOUND', 404)
    }
    if (!store.data.authenticated) return error('UNAUTHORIZED', 401)

    // ── Account ──
    if (path === '/me' && method === 'DELETE') { if (store.data.active) return error('CONNECTION_IN_PROGRESS', 409); store.reset('guest'); return reply(null, 204) }
    if (path === '/me' && method === 'PATCH') {
      if (typeof body.birthDate === 'string' && body.birthDate > `${new Date().getFullYear() - 14}-12-31`) return error('UNDER_14', 400)
      store.updateMe(body)
      return reply(store.me(image()))
    }
    if (path === '/me') return reply(store.me(image()))
    // Proposed (not in the backend yet): this account's agreements. A required term cannot be withdrawn (400 TERMS_REQUIRED).
    if (path === '/me/consents' && method === 'GET') return reply({ consents: LOCAL_TERMS.map(term => consentItem(store, term)) })
    const consentPath = path.match(/^\/me\/consents\/([A-Z_]+)$/)
    if (consentPath && method === 'PUT') {
      const term = LOCAL_TERMS.find(item => item.code === consentPath[1])
      if (!term) return error('TERM_NOT_FOUND', 404)
      if (term.required) return error('TERMS_REQUIRED', 400)
      if (typeof body.agreed !== 'boolean' || body.agreed && body.termVersionId !== term.termVersionId) return error('INVALID_REQUEST', 400)
      store.setConsent(term.code, term.termVersionId, body.agreed)
      return reply(consentItem(store, term))
    }
    if (path === '/me/settings' && method === 'PATCH') {
      // QA: `sessionStorage['capsule-local-settings-fail'] = '1'` makes saving fail (the settings tab's 「다시 저장」).
      let failing = false
      try { failing = globalThis.sessionStorage?.getItem('capsule-local-settings-fail') === '1' } catch { /* Storage blocked. */ }
      if (failing) return error('LOCAL_TEST_FAILURE', 503)
      for (const [key, value] of Object.entries(body)) {
        if (!(key in SETTING_VALUES) || value !== null && !SETTING_VALUES[key as keyof UserSettings](value)) return error('INVALID_SETTINGS', 400)
      }
      for (const [key, value] of Object.entries(body)) Object.assign(settings, { [key]: value === null ? DEFAULT_SETTINGS[key as keyof UserSettings] : value })
      return reply({ ...settings })
    }
    if (path === '/me/settings') return reply({ ...settings })
    if (path === '/avatars') {
      // Generated thumbnails replace the silhouettes once they exist (scripts/capture-avatar-thumbnails.mjs).
      await resolveLocalAvatarThumbnails(original, origin)
      // QA: `sessionStorage['capsule-local-avatars'] = 'empty'` shows the empty-list state.
      let empty = false
      try { empty = globalThis.sessionStorage?.getItem('capsule-local-avatars') === 'empty' } catch { /* Storage blocked. */ }
      return reply({ avatars: empty ? [] : localAvatarItems() })
    }
    if (path === '/home') {
      const today = new Date().toDateString()
      const ended = store.data.records.filter(record => new Date(record.endedAt).toDateString() === today)
      const last = store.data.records.slice().sort((a, b) => b.endedAt - a.endedAt)[0]
      const lastMate = last ? LOCAL_MATES.find(mate => String(mate.characterId) === last.characterIds[0]) : undefined
      return reply({ mates: LOCAL_MATES.map(card), activeConnection: store.summary(),
        lastMate: lastMate ? { id: lastMate.characterId, name: lastMate.name, illustrationUrl: mateArtwork(lastMate.mateId)?.hero ?? null } : null,
        todayPresentSeconds: ended.reduce((total, record) => total + record.focusSeconds, 0),
        todayConnectedSeconds: ended.reduce((total, record) => total + record.studySeconds, 0) })
    }

    // ── Credits · referrals · records · notifications ──
    if (path === '/credits') {
      store.expireAttendance()
      return reply({ ...store.credits(), todayUsed: store.data.wallet.usedToday, invitedFriends: store.data.invitation.invitedCount })
    }
    if (path === '/credits/transactions') {
      // Newest first; `cursor` is the last id of the page before (ids grow with time); `size` 1–50 (default 20).
      const filter = url.searchParams.get('filter') ?? 'ALL'
      const size = Number(url.searchParams.get('size') ?? 20)
      const cursor = url.searchParams.get('cursor')
      if (!['ALL', 'ATTENDANCE', 'USE', 'INVITE'].includes(filter) || !Number.isInteger(size) || size < 1 || size > 50 || (cursor !== null && !/^\d+$/.test(cursor))) {
        return error('INVALID_REQUEST', 400)
      }
      const items: CreditTransaction[] = store.data.wallet.entries.map((entry, index) => ({ id: store.data.wallet.entries.length - index, type: ENTRY_TYPES[entry.kind],
        title: entry.description, change: entry.change, balanceAfter: entry.balance, createdAt: new Date(entry.at).toISOString() }))
      const matching = items.filter(item => (filter === 'ALL' || item.type === filter) && (cursor === null || item.id! < Number(cursor)))
      const page = matching.slice(0, size)
      return reply({ items: page, nextCursor: matching.length > size ? String(page.at(-1)!.id) : null })
    }
    if (path === '/referrals/me') {
      const invitation = store.data.invitation
      // 35 `friends`, newest first: those who entered my code and have not finished a connection, then the rewarded ones.
      const day = 86_400_000, now = Date.now()
      const joined = Array.from({ length: invitation.joinedCount ?? 0 }, (_, index) => ({
        nickname: LOCAL_FRIEND_NAMES[(invitation.invitedCount + index) % LOCAL_FRIEND_NAMES.length], status: 'JOINED', rewarded: false,
        joinedAt: new Date(now - (index + 1) * 3_600_000).toISOString() }))
      const rewarded = Array.from({ length: invitation.invitedCount }, (_, index) => ({
        nickname: LOCAL_FRIEND_NAMES[index % LOCAL_FRIEND_NAMES.length], status: 'QUALIFIED', rewarded: true,
        joinedAt: new Date(now - (invitation.invitedCount - index + 1) * 2 * day).toISOString() })).reverse()
      return reply({ code: invitation.code, link: new URL(`/i/${invitation.code}`, origin).href, rewardedCount: invitation.invitedCount, maxRewards: 10,
        rewardedCredits: invitation.rewardedCredits, friends: [...joined, ...rewarded], canEnterCode: invitation.canRedeem && !store.data.details.referralRegistered,
        codeInputDeadline: invitation.canRedeem ? new Date(Date.now() + 7 * 86_400_000).toISOString() : null })
    }
    // 52 · 53 attendance API (attendance-source.ts `attendance-api`, the default); 404 under the `credits` QA switch.
    if (path === '/attendance' && method === 'GET') return store.attendanceApi ? reply(store.attendanceStatus()) : error('NOT_FOUND', 404)
    if (path === '/attendance/check-in' && method === 'POST') {
      if (!store.attendanceApi) return error('NOT_FOUND', 404)
      const result = store.checkInAttendance()
      if (result === 'already') return error('ALREADY_CHECKED_IN', 409)
      if (result === 'completed') return error('ATTENDANCE_COMPLETED', 409)
      return reply(result, 201)
    }
    if (path === '/referrals' && method === 'POST') {
      if (typeof body.code !== 'string' || !deviceOk) return error('INVALID_REQUEST', 400)
      const failure = store.enterReferral(body.code)
      if (failure) return error(failure, failure === 'REFERRAL_CODE_NOT_FOUND' ? 404 : failure === 'REFERRAL_ALREADY_ENTERED' ? 409 : 400)
      return reply({ inviterNickname: '민수', rewardOnFirstConnection: 1000 }, 201)
    }
    if (path === '/records') {
      const range = url.searchParams.get('range')
      if (!range || !['WEEK', 'MONTH', 'YEAR'].includes(range)) return error('INVALID_REQUEST', 400)
      const mateId = url.searchParams.get('mateId')
      // QA: `capsule-local-records-delay` = ms (a slow 38, for the records page's period switches).
      const slow = Number(qa('capsule-local-records-delay'))
      if (slow > 0) await new Promise(resolve => setTimeout(resolve, Math.min(slow, 15_000)))
      return reply(records(range, url.searchParams.get('date'), mateId ? Number(mateId) : null))
    }
    if (path === '/connections' && method === 'GET') {
      // QA: `capsule-local-connections` = `error` makes 54 answer 503; `capsule-local-connections-delay` = ms slows it.
      if (qa('capsule-local-connections') === 'error') return error('LOCAL_TEST_FAILURE', 503)
      const slow = Number(qa('capsule-local-connections-delay'))
      if (slow > 0) await new Promise(resolve => setTimeout(resolve, Math.min(slow, 15_000)))
      const answer = connectionList(url.searchParams)
      return answer ? reply(answer) : error('INVALID_REQUEST', 400)
    }
    // 43 · 44. QA: `sessionStorage['capsule-local-notifications']` = `empty` (none) or `error` (43 answers 503).
    if (path === '/notifications' || path === '/notifications/read') {
      const mode = qa('capsule-local-notifications')
      if (mode === 'error' && path === '/notifications') return error('LOCAL_TEST_FAILURE', 503)
      const list = mode === 'empty' ? [] : notifications
      const unreadCount = () => list.filter(item => !item.read).length
      if (path === '/notifications/read') {
        if (method !== 'POST') return error('METHOD_NOT_ALLOWED', 405)
        const ids = Array.isArray(body.ids) ? new Set(body.ids as unknown[]) : null
        for (const item of list) if (!ids || ids.has(item.id)) item.read = true
        return reply({ unreadCount: unreadCount() })
      }
      const size = Number(url.searchParams.get('size') ?? 20)
      const before = url.searchParams.get('before')
      if (!Number.isInteger(size) || size < 1 || size > 50 || (before !== null && !/^\d+$/.test(before))) return error('INVALID_REQUEST', 400)
      const older = list.filter(item => before === null || item.id < Number(before))
      const page = older.slice(0, size)
      return reply({ items: page.map(item => ({ ...item, createdAt: new Date(item.createdAt).toISOString() })), unreadCount: unreadCount(),
        nextBefore: older.length > size ? page[page.length - 1]!.id : null })
    }
    if (path === '/feedback' && method === 'POST') return reply({ feedbackId: Date.now() }, 201)
    const messageMatch = path.match(/^\/messages\/([^/]+)\/(rating|report)$/)
    if (messageMatch) {
      const requestId = decodeURIComponent(messageMatch[1]!)
      if (!store.data.messages.some(message => (message.requestId ?? message.id) === requestId && message.sender === 'character')) return error('MESSAGE_NOT_FOUND', 404)
      if (messageMatch[2] === 'rating') {
        if (method !== 'PUT' || !(body.rating === 'UP' || body.rating === 'DOWN' || body.rating === null)) return error('INVALID_REQUEST', 400)
        if (body.rating === null) ratings.delete(requestId); else ratings.set(requestId, body.rating)
        return reply(null, 204)
      }
      const reason = body.reason, detail = typeof body.detail === 'string' ? body.detail.trim() : ''
      if (method !== 'POST' || !['INAPPROPRIATE', 'VIOLENT', 'OUT_OF_CHARACTER', 'OTHER'].includes(String(reason)) || detail.length > 300 || (reason === 'OTHER' && !detail)) return error('INVALID_REQUEST', 400)
      if (reported.has(requestId)) return error('ALREADY_REPORTED', 409)
      reported.add(requestId)
      return reply({ reportId: Date.now() }, 201)
    }

    // ── Mates ──
    if (path === '/mates/me') return reply({ mates: myMates() })
    const mateMatch = path.match(/^\/mates\/(\d+)(\/.*)?$/)
    if (mateMatch) {
      const mate = LOCAL_MATES.find(value => value.characterId === Number(mateMatch[1]))
      if (!mate) return error('MATE_NOT_FOUND', 404)
      const rest = mateMatch[2] ?? ''
      if (!rest) return reply(detail(mate))
      if (rest === '/episodes' && method === 'GET') return reply(episodes(mate))
      if (rest === '/episode' && method === 'PUT') {
        const picked = pickEpisode(mate, body.code)
        return picked.code ? error(picked.code, picked.status) : reply(picked.data)
      }
      // 46: 204 while the mate is coming soon (again on a second request), 409 once it is open.
      if (rest === '/alert') return comingSoon(mate) ? reply(null, 204) : error('MATE_ALREADY_OPEN', 409)
      if (rest === '/conversation/reset') {
        // Allowed during a connection (backend #404 · #405, 2026-12-02). QA `capsule-local-reset-conflict` = `1` answers as an
        // older server does: 409 `CONNECTION_IN_PROGRESS` while this mate is connected (nothing changes).
        if (store.data.active?.characterId === mate.characterId && qa('capsule-local-reset-conflict') === '1') return error('CONNECTION_IN_PROGRESS', 409)
        store.resetConversation(mate.characterId)
        return reply(null, 204)
      }
      if (rest === '/messages') {
        // QA: `capsule-local-chat-delay` = ms (a slow 32), `capsule-local-chat-fail` = N (the next N reads answer 503).
        const slow = Number(qa('capsule-local-chat-delay'))
        if (slow > 0) await new Promise(resolve => setTimeout(resolve, Math.min(slow, 30_000)))
        const failing = Number(qa('capsule-local-chat-fail'))
        if (failing > 0) {
          try { globalThis.sessionStorage?.setItem('capsule-local-chat-fail', String(failing - 1)) } catch { /* Storage blocked. */ }
          return error('LOCAL_TEST_FAILURE', 503)
        }
        const size = Number(url.searchParams.get('size') ?? 20)
        if (!Number.isInteger(size) || size < 1 || size > 50) return error('INVALID_REQUEST', 400)
        const list = store.data.messages.filter(message => message.characterId === String(mate.characterId) && /^\d+$/.test(message.sessionId))
          .slice().sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
        const cursor = Number(url.searchParams.get('cursor') ?? 0)
        const page = list.slice(cursor, cursor + size)
        const messages: ChatMessage[] = page.map(message => ({ messageId: messageIdOf(message.id), trigger: message.trigger ?? null,
          ...(message.trigger ? {} : { requestId: message.requestId ?? message.id }), sender: message.sender === 'user' ? 'USER' : 'MATE', content: message.text,
          inputType: message.sender === 'user' ? 'TEXT' : null, rating: message.sender === 'user' ? null : ratings.get(message.requestId ?? message.id) ?? null, createdAt: new Date(message.createdAt ?? 0).toISOString(), connectionId: Number(message.sessionId) }))
        return reply({ messages, nextCursor: cursor + size < list.length ? String(cursor + size) : null })
      }
      // 55: 204 (an already deleted line too); another mate's or an unknown id is 404 `MESSAGE_NOT_FOUND`.
      const deleteMatch = rest.match(/^\/messages\/(\d+)$/)
      if (deleteMatch && method === 'DELETE') {
        // QA: `capsule-local-delete-fail` = N (the next N deletes answer 503).
        const failing = Number(qa('capsule-local-delete-fail'))
        if (failing > 0) {
          try { globalThis.sessionStorage?.setItem('capsule-local-delete-fail', String(failing - 1)) } catch { /* Storage blocked. */ }
          return error('LOCAL_TEST_FAILURE', 503)
        }
        const messageId = Number(deleteMatch[1])
        if (deletedIds.has(messageId)) return reply(null, 204)
        const found = store.data.messages.find(message => messageIds.get(message.id) === messageId && message.characterId === String(mate.characterId))
        if (!found) return error('MESSAGE_NOT_FOUND', 404)
        store.data.messages = store.data.messages.filter(message => message !== found); store.changed()
        deletedIds.add(messageId)
        return reply(null, 204)
      }
      return error('NOT_FOUND', 404)
    }

    // ── Connections ──
    if (path === '/connections' && method === 'POST') {
      const mate = LOCAL_MATES.find(value => value.characterId === body.mateId)
      if (!mate) return error('MATE_NOT_FOUND', 404)
      if (store.data.onboardingRequired) return error('ONBOARDING_REQUIRED', 403)
      if (comingSoon(mate)) return error('MATE_COMING_SOON', 409)
      if (store.data.active) return error('CONNECTION_ALREADY_IN_PROGRESS', 409, { connectionId: store.data.active.id })
      // The server picks the episode at the start and keeps it (2026-11-29): the current one of 50.
      const picked = episodes(mate).current ?? undefined
      store.start(mate.characterId)
      store.data.active!.episode = picked
      const intro = firstIntro(mate, picked)
      store.changed()
      const firstMeet = !store.data.records.some(record => record.characterIds[0] === String(mate.characterId))
      // Backend #353 · #354: her first words come with 16 (`greeting.line`) and are kept for 32 as a line with `trigger: GREETING`.
      const greetingLine = mateLine(mate.mateId, 'greet')
      if (greetingLine) {
        store.data.messages.push({ id: `local-greeting-${store.data.active!.id}`, sessionId: String(store.data.active!.id), characterId: String(mate.characterId), sender: 'character',
          text: greetingLine, voice: false, delivery: 'confirmed', createdAt: Date.now(), trigger: 'GREETING' })
        store.changed()
      }
      return reply({ ...figures(), startedAt: new Date(store.data.active!.startedAt).toISOString(), settings: { ...settings }, firstMeet, intro,
        greeting: { trigger: 'GREETING', intensity: null, line: greetingLine, expression: '웃음', audio: null },
        relation: { stage: LOCAL_AFFINITY.stage, stageName: LOCAL_AFFINITY.stageName }, credits: store.credits() }, 201)
    }
    const match = path.match(/^\/connections\/(\d+)(?:\/(.+))?$/)
    if (!match) return error('NOT_FOUND', 404)
    const connectionId = Number(match[1]), operation = match[2] ?? ''
    if (!operation) {
      if (store.data.active?.id === connectionId) return error('CONNECTION_IN_PROGRESS', 409)
      const report = store.data.records.find(record => Number(record.id) === connectionId)?.serverReport
      return report ? reply(report) : error('CONNECTION_NOT_FOUND', 404)
    }
    const active = store.data.active
    if (active?.id !== connectionId) {
      // 22 answers an ended connection with its record again.
      const report = operation === 'end' ? store.data.records.find(record => Number(record.id) === connectionId)?.serverReport : undefined
      if (report) return reply(report)
      return store.data.records.some(record => Number(record.id) === connectionId) ? error('CONNECTION_ENDED', 409) : error('CONNECTION_NOT_FOUND', 404)
    }
    const activeMate = store.activeMate()
    const reactions = LOCAL_REACTIONS[activeMate.mateId] ?? LOCAL_REACTIONS[BRAND_MATE_ID]!
    if (operation === 'resume') return reply({ ...figures(), connectedSeconds: active.studySeconds, presentSeconds: active.presentSeconds,
      cameraOnSeconds: Math.max(active.presentSeconds, active.cameraOnSeconds ?? 0), pipSeconds: active.pipSeconds ?? 0, tapCount: active.tapCount ?? 0 })
    if (operation === 'heartbeat' || operation === 'end') {
      if (!validConnectionTotals(body, (Date.now() - active.startedAt) / 1000)) return error('INVALID_CONNECTION_TIME', 400)
      const tapCount = validTapCount(body)
      if (tapCount === null) return error('INVALID_CONNECTION_TIME', 400)
      const totals = { connectedSeconds: body.connectedSeconds, presentSeconds: body.presentSeconds, cameraOnSeconds: body.cameraOnSeconds, pipSeconds: body.pipSeconds }
      if (operation === 'heartbeat') {
        store.heartbeat(totals, tapCount)
        // QA `capsule-local-stage-up`: once per connection, the stage-up a heartbeat previews (22 settles it).
        const raised = Number(qa('capsule-local-stage-up'))
        const stageUp = !active.stageUpTo && Number.isInteger(raised) && raised > LOCAL_AFFINITY.stage && raised <= 5
          ? { stage: raised, stageName: AFFINITY_STAGES.find(value => value.stage === raised)?.name, unlocked: [] } : null
        if (stageUp) { active.stageUpTo = raised; store.changed() }
        return reply({ minorRemainingSeconds: minorRemaining(), serverTime: new Date().toISOString(), stageUp })
      }
      const endType = (body.endType ?? 'NORMAL') as EndType
      if (!END_TYPES.has(endType)) return error('INVALID_REQUEST', 400)
      return reply(store.finish(totals, endType, tapCount))
    }
    if (operation === 'events') {
      const type = typeof body.type === 'string' ? body.type : ''
      if (!EVENT_TYPES.has(type) || typeof body.occurredAt !== 'string') return error('INVALID_EVENT', 400)
      const eventId = ++nextEventId
      eventTypes.set(eventId, type)
      const face = reactions[type]
      const trigger = type === 'IDLE_TALK' ? 'IDLE' : type
      return reply({ eventId, reaction: type === 'PRESENT' ? null : { trigger, intensity: type === 'AWAY' ? 1 : null, line: null, expression: face?.expression ?? null, audio: null } }, 201)
    }
    if (/^events\/\d+\/reaction$/.test(operation)) {
      const type = eventTypes.get(Number(operation.split('/')[1]))
      if (!type) return error('EVENT_NOT_FOUND', 404)
      if (typeof body.requestId !== 'string') return error('INVALID_REQUEST', 400)
      const face = reactions[type]
      // `tts: true` with 「메이트 음성」 on: the line comes with the test tone for 20 credits (text only when short).
      const voice = Boolean(face) && body.tts === true && settings.voiceEnabled && store.voiceLine()
      // Kept for 32 as a line she said first (`trigger`): quiet talk, away (the second reminder is `AWAY_2`), back.
      if (face) {
        const trigger = type === 'IDLE_TALK' ? 'IDLE' : type === 'AWAY' ? (Number(body.intensity) >= 2 ? 'AWAY_2' : 'AWAY') : type === 'RETURN' ? 'RETURN' : null
        if (trigger) {
          store.data.messages.push({ id: `local-event-${operation.split('/')[1]}`, sessionId: String(active.id), characterId: String(activeMate.characterId), sender: 'character',
            text: face.line, voice: false, delivery: 'confirmed', createdAt: Date.now(), trigger })
          store.changed()
        }
      }
      return reply({ requestId: body.requestId, characters: [{ characterId: activeMate.characterId, ...(face ? { content: face.line, expression: { name: face.expression, file: null } } : {}), fallback: false, audioBase64: voice ? LOCAL_VOICE_TONE_MP3 : null }],
        charged: voice ? 20 : 0, credits: body.tts === true ? store.credits() : null })
    }
    if (operation === 'messages/stream' || operation === 'messages') {
      if (body.characterId !== activeMate.characterId) return error('CHARACTER_NOT_IN_SESSION', 400)
      if (typeof body.requestId !== 'string' || typeof body.content !== 'string') return error('INVALID_REQUEST', 400)
      if (!body.content.trim()) return error('EMPTY_MESSAGE', 400)
      if (body.mode !== undefined && body.mode !== 'BASIC' && body.mode !== 'ADVANCED') return error('INVALID_REQUEST', 400)
      store.expireAttendance()
      const advanced = body.mode === 'ADVANCED' || body.mode === undefined && store.data.settings.advanced
      // 20 · 28 (#372): 기본 모드 replies are capped per day. QA `capsule-local-chat-limit` = N: the (N+1)-th is refused, before
      // any stream opens (plain JSON), with `detail.resetAt` = the next 00:00 KST. Not counted: 고급 모드, a resend.
      const chatLimit = qa('capsule-local-chat-limit')
      if (!advanced && chatLimit !== null && Number.isInteger(Number(chatLimit)) && !basicRequests.has(body.requestId) && basicRequests.size >= Number(chatLimit)) {
        return error('DAILY_CHAT_LIMIT', 429, { resetAt: new Date(nextSeoulMidnight(Date.now())).toISOString() })
      }
      if (!advanced) basicRequests.add(body.requestId)
      // 28 with `tts: true` and 「메이트 음성」 on: a voice turn (20 more), the test tone in pieces (20 never asks: no voice).
      const answer = store.reply(body.requestId, body.content, advanced, operation === 'messages/stream' && body.tts === true && settings.voiceEnabled)
      if (!answer) return error('CREDIT_INSUFFICIENT', 409, { credits: store.credits() })
      // QA: `sessionStorage['capsule-local-stream'] = 'legacy'` answers in an old server's shape (no `lines`, voice pieces
      // without `expression`): the reply keeps one face.
      const quirk = qa('capsule-local-stream')
      const lines = quirk === 'legacy' ? null : localReplyLines(activeMate.mateId, answer.content, answer.resend === true)
      const result = { requestId: body.requestId, characterId: activeMate.characterId, content: answer.content, affinity: answer.affinity, emotion: '웃음',
        expression: LOCAL_REPLY_EXPRESSIONS[activeMate.mateId] ?? LOCAL_REPLY_EXPRESSIONS[BRAND_MATE_ID], fallback: false, audioBase64: null, motion: null,
        mode: advanced ? 'ADVANCED' : 'BASIC', charged: answer.charged, credits: store.credits(), safety: null, background: null, voice: answer.voice,
        ...(lines ? { lines } : {}),
        // #364 · #365: the ids 32 and 55 use (a resend gets the same ones). QA: `capsule-local-stream` = `legacy` sends none, as an old server.
        ...(quirk === 'legacy' ? {} : { userMessageId: messageIdOf(`local-user-${body.requestId}`), replyMessageId: messageIdOf(`local-reply-${body.requestId}`) }) }
      if (operation === 'messages') return reply(result)
      // As the server: voice pieces between the replies and after `done`, then `audio_end`.
      // QA: `sessionStorage['capsule-local-stream']` replays what production sent on 2026-11-29 —
      //   `voice-missing`: a voiced turn (`done.voice` true, charged) whose speech failed: no piece, then
      //     `audio_end` `{ chunks: 0, complete: false }`;
      //   `internal-format`: one `reply` mid-stream in the server's internal format (「표정: …\n지문: …\n말:」) before
      //     the line itself comes back.
      // Voice: each sentence read in two pieces (cuts of one mp3, so a sentence starts a new file), each piece with its
      // sentence's face (28 `audio.expression`). The old server's shape: the tone in three cuts, no faces.
      const pieces: { data: string; expression?: { name: string; file: null } | null }[] = !answer.voice || quirk === 'voice-missing' ? []
        : !lines ? localVoicePieces(3).map(data => ({ data }))
          : lines.flatMap(line => localVoicePieces(2).map(data => ({ data, expression: line.expression })))
      const replies = quirk === 'internal-format'
        ? [result.content.slice(0, 3), '표정: 기본\n지문: 살짝 웃으며 고개를 끄덕인다.\n말:', `표정: 기본\n지문: 살짝 웃으며 고개를 끄덕인다.\n말: ${result.content.slice(0, 6)}`, result.content]
        : [result.content.slice(0, 3), result.content]
      const stream = new ReadableStream<Uint8Array>({ async start(controller) {
        const encoder = new TextEncoder()
        const send = (event: string, data: unknown) => controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
        let seq = 0
        for (const content of replies) {
          if (signal?.aborted) { controller.close(); return }
          send('reply', { content })
          if (seq < pieces.length - 1) { send('audio', { seq, format: 'mp3', ...pieces[seq] }); seq++ }
          await new Promise(resolve => setTimeout(resolve, quirk === 'internal-format' ? 450 : 100))
        }
        // QA: `capsule-local-reply-delay` = ms the reply waits before `done` (the chat's 「대화 초기화」 stays disabled meanwhile).
        const hold = Math.min(Number(qa('capsule-local-reply-delay')) || 0, 60_000)
        if (hold > 0) await new Promise(resolve => setTimeout(resolve, hold))
        send('done', result)
        for (; seq < pieces.length; seq++) {
          await new Promise(resolve => setTimeout(resolve, 120))
          if (signal?.aborted) { controller.close(); return }
          send('audio', { seq, format: 'mp3', ...pieces[seq] })
        }
        if (pieces.length) send('audio_end', { chunks: pieces.length, complete: true })
        else if (answer.voice) send('audio_end', { chunks: 0, complete: false })
        controller.close()
      } })
      return new Response(stream, { headers: { 'content-type': 'text/event-stream' } })
    }
    return error('NOT_FOUND', 404)
  }
}

type LocalNotification = { id: number; type: string; title: string; body: string | null; link: string | null; read: boolean; createdAt: number }
function localNotifications(now: number): LocalNotification[] {
  const MINUTE = 60_000
  const fresh: Omit<LocalNotification, 'id'>[] = [
    { type: 'STAGE_UP', title: '채린과 한 걸음 가까워졌어요', body: '새 세계관이 열렸어요 · EP.03 주말 오후의 카페', link: '/mates/me', read: false, createdAt: now - 4 * MINUTE },
    { type: 'ATTENDANCE', title: '출석 보상 100 크레딧을 받았어요', body: null, link: '/credits', read: false, createdAt: now - 3 * 60 * MINUTE },
    { type: 'REFERRAL_REWARD', title: '친구가 첫 연결을 마쳤어요', body: '초대 보상 1,000 크레딧이 들어왔어요.', link: '/credits/invite', read: true, createdAt: now - 26 * 60 * MINUTE },
    { type: 'NOTICE', title: '바깥 링크는 열리지 않아요', body: '앱 밖 주소가 담긴 알림은 눌러도 이동하지 않아요.', link: 'https://example.com', read: true, createdAt: now - 3 * 24 * 60 * MINUTE },
  ]
  const older = Array.from({ length: 22 }, (_, index): Omit<LocalNotification, 'id'> => ({
    type: 'ATTENDANCE', title: '출석 보상 100 크레딧을 받았어요', body: null, link: '/credits', read: index > 1,
    createdAt: now - (4 + index) * 24 * 60 * MINUTE,
  }))
  const all = [...fresh, ...older]
  return all.map((item, index) => ({ ...item, id: all.length - index }))
}
