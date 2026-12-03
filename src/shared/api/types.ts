// Matches the backend OpenAPI 2026-11-25 (docs/BACKEND_OPENAPI_2026-11-25.json) and Backend_lab@10a67d1; 16 · 17
// `episode` · `outfit` and 50 follow the 2026-11-29 snapshot (docs/BACKEND_OPENAPI_2026-11-29.json).
// Field meanings and required-ness follow docs/BACKEND_API.md (schema dictionary) where OpenAPI is silent.
// OpenAPI name clashes are fixed by hand here: `Item` (34 credit item vs 43 notification vs 50 episode: `EpisodeItem`),
// `Recent` (37 vs 38), and 30's request body (`JsonNode` → `UserSettingsPatch`).

/** Wire response. ApiClient returns the inner payload types below; empty completions resolve to null. */
export type ApiResponse<T> = {
  success?: boolean
  data?: T
}

// ── Common ────────────────────────────────────────────────────────────────────────────────

/** `CUBISM` (`.model3.json`) or `ALIVING2D_V2` (Aliving2D bundle `model.json`). */
export type ModelFormat = 'CUBISM' | 'ALIVING2D_V2' | (string & {})

/** 9 · 31 · 48 `model`. URLs are CDN + storage path (ContentMapper.model). */
export type ModelInfo = {
  format?: ModelFormat
  modelJsonUrl?: string
  scale?: number
  offsetX?: number
  offsetY?: number
  /** Aliving2D `engine.js`; null until registered (2026-11-25 production: all null). */
  engineUrl?: string | null
  playerUrl?: string | null
  reactionsUrl?: string | null
}

/** 16 · 17 `mate` · `avatar`: ModelInfo spread out with the figure's id, name and image. */
export type Figure = ModelInfo & {
  id?: number
  name?: string
  profileImageUrl?: string
}

/** 8 · 16 · 19 · 20 · 28 · 33 credit summary. `todayRemaining` is the authoritative total (includes business & refund). */
export type Credits = {
  todayRemaining?: number
  /** Attendance credit left: from 00:00 to 05:00 yesterday's rest and today's together. */
  attendanceRemaining?: number
  /** The soonest attendance part to go (the next day's 05:00 KST after receiving); with none left, when today's would go. */
  attendanceExpiresAt?: string
  inviteBalance?: number
  /** Operational/admin grant balance (never expires). */
  businessBalance?: number
  /** `todayRemaining` < 100. */
  low?: boolean
  /** `todayRemaining` = 0. */
  exhausted?: boolean
  /** Today's attendance credits were granted by this very request (once a day). */
  attendanceGrantedNow?: boolean
}

export type ConnectionMode = 'BASIC' | 'ADVANCED'
export type TalkFrequencySetting = 'QUIET' | 'SOMETIMES' | 'OFTEN'
export type VoiceSpeedSetting = 'SLOW' | 'NORMAL' | 'FAST'
export type PipSizeSetting = 'S' | 'M' | 'L'

/** 29 · 30 response, 16 `settings`. Keys never saved come back as defaults. */
export type UserSettings = {
  talkFrequency?: TalkFrequencySetting
  voiceEnabled?: boolean
  voiceVolume?: number
  voiceSpeed?: VoiceSpeedSetting
  pipBubble?: boolean
  defaultMode?: ConnectionMode
  pipSize?: PipSizeSetting
}
/** 30 request: only the keys to change; `null` restores the default. Unknown keys are 400 `INVALID_SETTINGS`. */
export type UserSettingsPatch = { [K in keyof UserSettings]?: UserSettings[K] | null }

// ── Auth (1–7, 24–26) ─────────────────────────────────────────────────────────────────────

export type TermVersion = {
  termVersionId?: number
  code?: string
  name?: string
  required?: boolean
  content?: string
}
export type TermsResponse = { terms?: TermVersion[] }

/**
 * 56 · 57 (deployed 2026-12-02, docs/BACKEND_API.md §7): this account's agreements. `GET /me/consents` →
 * `{ consents: ConsentItem[] }`; `PUT /me/consents/{code}` (optional terms only) → one `ConsentItem`.
 */
export type ConsentItem = {
  code?: string
  /** The version agreed to (not necessarily the latest one). */
  termVersionId?: number
  name?: string
  required?: boolean
  agreed?: boolean
  agreedAt?: string | null
  withdrawnAt?: string | null
  latestTermVersionId?: number
}
export type ConsentsResponse = { consents?: ConsentItem[] }
/** `{ agreed: false }` withdraws; `{ agreed: true, termVersionId }` agrees (again) to that version. */
export type ConsentUpdateRequest = { agreed: boolean; termVersionId?: number }

export type EmailRequest = { email: string }
export type ExpiresResponse = { expiresInSeconds?: number }
export type ConfirmRequest = { email: string; code: string }
export type VerificationResponse = { verificationToken?: string }

export type SignupRequest = {
  verificationToken: string
  password: string
  nickname: string
  agreedTermVersionIds: number[]
  /** `YYYY-MM-DD`, required. Under 14: 400 `UNDER_14`. */
  birthDate: string
  /** Device value, 1–64 chars, required (device-hash.ts). */
  deviceHash: string
}
export type LoginRequest = { email: string; password: string }
export type LoginResponse = {
  accessToken?: string
  userId?: number
  /** True when the avatar or the birth date is missing (always true right after signup). */
  onboardingRequired?: boolean
}

export type KakaoRequest = {
  code: string
  redirectUri: string
  /** Required for existing users too (AuthService.java:189); saved only on signup. */
  deviceHash: string
}
export type KakaoResponse = LoginResponse & { isNewUser?: boolean }

export type AccessTokenResponse = { accessToken?: string }
export type PasswordResetRequest = { token: string; newPassword: string }

// ── Me · home (8–11, 27, 29–31, 43–46, 48) ────────────────────────────────────────────────

/** 8 · 11 `activeConnection` (OpenAPI name `ActiveSessionSummary`). */
export type ActiveConnectionSummary = {
  connectionId?: number
  /** Mate id (= character id). */
  mateId?: number
  mateName?: string
  startedAt?: string
}

export type MeResponse = {
  userId?: number
  nickname?: string
  email?: string | null
  /** Avatar or birth date missing. */
  onboardingRequired?: boolean
  activeConnection?: ActiveConnectionSummary | null
  /** Avatar thumbnail; null before an avatar. */
  profileImage?: string | null
  birthDate?: string | null
  isMinor?: boolean
  honorific?: string | null
  aboutMe?: string | null
  referralCode?: string
  /** Reading /me grants the day's attendance credits. */
  credits?: Credits
  loginType?: 'EMAIL' | 'KAKAO' | (string & {})
  unreadNotifications?: number
  /** Selected avatar id (sent since 2026-12-02, backend #402). */
  avatarId?: number
}

/** 10: sends only the fields to change. */
export type UpdateMeRequest = {
  nickname?: string
  avatarId?: number
  /** Saved once, only while empty. */
  birthDate?: string
  /** 1–10 chars; empty string clears. Front-end name: `callName`. */
  honorific?: string
  /** 0–50 chars; empty string clears. */
  aboutMe?: string
}

export type AvatarItem = {
  id?: number
  name?: string
  thumbnailUrl?: string
  model?: ModelInfo
}
export type AvatarsResponse = { avatars?: AvatarItem[] }

/** 11 `mates[]`. */
export type MateCard = {
  id?: number
  name?: string
  oneLiner?: string | null
  ageRating?: 'ALL' | 'ADULT' | (string & {})
  hashtags?: string[]
  cardImageUrl?: string | null
  comingSoon?: boolean
}
export type LastMate = { id?: number; name?: string; illustrationUrl?: string | null }

export type HomeResponse = {
  /** Today (midnight KST boundary), ended connections only. */
  todayPresentSeconds?: number
  todayConnectedSeconds?: number
  activeConnection?: ActiveConnectionSummary | null
  /** Null on a first visit. */
  lastMate?: LastMate | null
  mates?: MateCard[]
}

/** 31. */
export type MateDetailResponse = {
  /** Mate id = character id (20 `characterId`). */
  id?: number
  name?: string
  oneLiner?: string | null
  ageRating?: 'ALL' | 'ADULT' | (string & {})
  hashtags?: string[]
  illustrationUrl?: string | null
  voiceSampleUrl?: string | null
  world?: string | null
  myRole?: string | null
  intro?: string | null
  /** Null while coming soon. */
  model?: ModelInfo | null
  comingSoon?: boolean
  /** True → the chat room (32) has earlier messages. */
  hasConversation?: boolean
}

/** 48 `mates[]` (public, no login). `model` is the same value as 31's. */
export type LoginMate = {
  id?: number
  name?: string
  ageRating?: string
  cardImageUrl?: string | null
  model?: ModelInfo | null
}
export type LoginMatesResponse = { mates?: LoginMate[] }

/** 50 `episodes[].background` · `outfit` (OpenAPI `Look`). */
export type EpisodeLook = { code?: string; name?: string; imageUrl?: string | null }
/** 50 `episodes[]` (OpenAPI `Item`): one scene of the mate, for the pick / unlock previews. */
export type EpisodeItem = {
  /** `EP01` … */
  code?: string
  title?: string | null
  unlockStage?: number | null
  unlocked?: boolean | null
  background?: EpisodeLook | null
  outfit?: EpisodeLook | null
  place?: string | null
  summary?: string | null
  sampleLine?: string | null
  unlockedAt?: string | null
  /**
   * Requested 2026-12-03 (not on the server yet): whether 51 takes this episode now. Absent: the response's `selectable`
   * stands for every open episode (mate-worlds.ts `worldContentFromEpisodes`).
   */
  selectable?: boolean | null
}
/** 50 `GET /mates/{mateId}/episodes` (51 answers the same). `current`: the episode the next connection uses. */
export type EpisodesResponse = {
  current?: string | null
  /**
   * Today: true once every episode is open (51 can pick one then). Requested 2026-12-03: true once any is open (51 takes
   * any open episode). The screens go by each episode's `unlocked` and handle 51's 409.
   */
  selectable?: boolean
  stage?: number | null
  episodes?: EpisodeItem[]
}

/** 43 `items[]` (OpenAPI `Item`). */
export type NotificationItem = {
  id?: number
  type?: 'STAGE_UP' | 'ATTENDANCE' | 'REFERRAL_REWARD' | (string & {})
  title?: string
  body?: string | null
  /** `/mates/me` · `/credits` · `/credits/invite`. */
  link?: string | null
  read?: boolean
  createdAt?: string
}
export type NotificationList = { items?: NotificationItem[]; unreadCount?: number; nextBefore?: number | null }
export type ReadRequest = { ids?: number[] }
export type Unread = { unreadCount?: number }
export type WaitlistRequest = { email: string }

// ── Connection (16–23, 28) ────────────────────────────────────────────────────────────────

export type StartRequest = { mateId: number }

/** 16 · 17 `me`. */
export type Me = { nickname?: string; honorific?: string | null; profileImageUrl?: string }

/** 16 `greeting`, 18 `reaction`. `expression` is a string here (an object in 19 · 20 · 28). */
export type ReactionView = {
  trigger?: 'GREETING' | 'AWAY' | 'RETURN' | 'IDLE' | (string & {})
  intensity?: number | null
  /** 16 `greeting`: her first words (backend #353 · #354; null on an older server). Other reactions carry no line yet; dialogue comes from 19. */
  line?: string | null
  expression?: string | null
  audio?: unknown
}
/** 16 `relation`. */
export type RelationNow = { stage?: number; stageName?: string }
/** 16 · 17 `backgrounds[]`: every background of the mate; `background` names the connection's by `code`. */
export type BackgroundView = { code?: string; name?: string; imageUrl?: string }
/**
 * 16 · 17 `outfit` (OpenAPI `OutfitView`): what the mate wears in the connection's episode. `code` is matched against
 * the v2 model's `outfits[].label` (one model, outfits inside it); null or no match → the model's `default`.
 */
export type OutfitView = { code?: string; name?: string; imageUrl?: string | null }

export type StartResponse = {
  connectionId?: number
  startedAt?: string
  mate?: Figure
  avatar?: Figure
  me?: Me
  settings?: UserSettings
  serverTime?: string
  firstMeet?: boolean
  greeting?: ReactionView | null
  minorRemainingSeconds?: number | null
  relation?: RelationNow
  credits?: Credits
  backgrounds?: BackgroundView[]
  /** The episode's background `code` (11-29: fixed for the whole connection; 20 · 28 `background` stays null then). */
  background?: string | null
  /** The episode (scene) the server picked at the start, e.g. `EP01`; it stays until the connection ends. */
  episode?: string | null
  outfit?: OutfitView | null
  /**
   * Requested 2026-12-03 (name provisional, not on the server yet): the scene's narration, only on the first connection
   * of this mate in this scene (paragraphs split by `\n\n`); null otherwise. 17 has none (adapters.ts `connectionIntro`).
   */
  intro?: WorldIntroView | null
}

/** 16 `intro` (requested 2026-12-03). */
export type WorldIntroView = { text?: string }

/** 17: the same figures plus the last heartbeat totals (no startedAt · greeting · settings · relation · credits). */
export type ResumeResponse = {
  connectionId?: number
  mate?: Figure
  avatar?: Figure
  me?: Me
  connectedSeconds?: number
  presentSeconds?: number
  cameraOnSeconds?: number
  pipSeconds?: number
  minorRemainingSeconds?: number | null
  serverTime?: string
  backgrounds?: BackgroundView[]
  /** Same as 16: the episode the connection started with, its background and outfit. */
  background?: string | null
  episode?: string | null
  outfit?: OutfitView | null
  /** Strokes so far: the largest 21 · 22 total, 0 when none (backend 2026-12-01); the count continues from it. Absent on an older server. */
  tapCount?: number
}

/** 18: `PRESENT` · `AWAY` · `RETURN` · `IDLE_TALK` only; anything else is 400 `INVALID_EVENT`. */
export type ConnectionEventType = 'PRESENT' | 'AWAY' | 'RETURN' | 'IDLE_TALK'
export type EventRequest = {
  type: ConnectionEventType
  /** AWAY: when the face stopped being seen. */
  occurredAt: string
}
export type EventResponse = {
  eventId?: number
  /** Null for PRESENT. */
  reaction?: ReactionView | null
}

export type MotionRef = { group?: string; file?: string }
export type ExpressionRef = { name?: string; file?: string | null }

export type ReactionRequest = {
  requestId: string
  /** AWAY only, 1–3. */
  intensity?: number
  tts?: boolean
}
export type ReactionCharacter = {
  characterId?: number
  content?: string
  emotion?: string | null
  motion?: MotionRef | null
  expression?: ExpressionRef | null
  fallback?: boolean
  audioBase64?: string | null
}
export type ReactionResponse = {
  requestId?: string
  characters?: ReactionCharacter[]
  charged?: number
  /** Only when sent with `tts: true`. */
  credits?: Credits | null
}

/** 21 · 22: all four are totals since the start, required, `0 ≤ present ≤ cameraOn ≤ connected ≤ elapsed`, `pip ≤ connected`. */
export type ConnectionTotals = {
  connectedSeconds: number
  presentSeconds: number
  cameraOnSeconds: number
  pipSeconds: number
}
/**
 * 21 · 22 `tapCount` (backend api.md, 2026-12-01): the strokes of the mate in this connection so far, a total since the start
 * (optional; the server keeps only a value larger than what it already has, 0 ≤ n ≤ 100,000; 22 without it keeps 21's last).
 */
export type TapCountField = { tapCount?: number }
export type HeartbeatRequest = ConnectionTotals & TapCountField

export type Unlocked = {
  type?: 'EXPRESSION' | 'VOICE_LINE' | (string & {})
  title?: string
  unlockStage?: number
  expressionName?: string | null
  assetUrl?: string | null
}
export type StageUp = { stage?: number; stageName?: string; unlocked?: Unlocked[] }
export type HeartbeatResponse = {
  /** Under 19: today's remaining connection seconds; 0 → end with `MINOR_LIMIT`. */
  minorRemainingSeconds?: number | null
  serverTime?: string
  /** Once per stage per connection; the real settlement is 22. */
  stageUp?: StageUp | null
}

/** 22. `CANCELLED` (backend #253, 2026-11-28): the user cancelled during the pickup; the server leaves that connection out of
 * every count and time (home, 37 내 메이트, 38 내 기록). */
export type EndType = 'NORMAL' | 'AUTO_AWAY' | 'MINOR_LIMIT' | 'CANCELLED'
export type EndRequest = ConnectionTotals & TapCountField & { endType?: EndType }

export type AffinityChange = {
  delta?: number
  points?: number
  level?: number
  /** @deprecated always false */
  levelUp?: boolean
  stage?: number
  stageName?: string
}

export type Background = { code?: string; name?: string; imageUrl?: string }

export type MessageRequest = {
  requestId: string
  /** The connected mate's id (= mateId). */
  characterId: number
  content: string
  inputType: 'TEXT' | 'QUICK' | 'VOICE'
  /** BASIC (default, 0 credits) · ADVANCED (30 per turn). */
  mode?: ConnectionMode
  /** 28 only. */
  tts?: boolean
}

/**
 * 20 · 28 `done` `lines[]` (backend #360 · #362, 2026-12-01): the reply sentence by sentence, in order, each with its face.
 * Joined with one space they are `content`. A fallback line, a safety warning or a resend is one line (all of
 * `content`) with no face. Old servers send no `lines`.
 */
export type MessageLine = { content: string; emotion: string | null; expression: ExpressionRef | null }

/** 20 response, 28 `done`. */
export type MessageResponse = {
  requestId?: string
  characterId?: number
  content?: string
  /** The first sentence's face (`lines[0]`). */
  emotion?: string
  motion?: MotionRef | null
  expression?: ExpressionRef | null
  /** Checked by message-stream.ts `messageLines`: absent when the server sent none or any line was malformed. */
  lines?: MessageLine[]
  affinity?: AffinityChange
  fallback?: boolean
  /** Always null (voice comes as 28 `audio` events). */
  audioBase64?: string | null
  mode?: ConnectionMode
  charged?: number
  credits?: Credits
  safety?: 'WARNING' | null
  background?: Background | null
  voice?: boolean
  /**
   * The ids of this turn's lines (backend #364 · #365, 2026-12-01; the same as 32 `messageId`, what 55 deletes): the user's
   * line and the mate's reply, also a fallback line or a safety warning (they are saved too). A resend gets the same ids.
   * Old servers send none. message-stream.ts `withMessageIds` keeps them as a positive whole number's string, or drops them.
   */
  userMessageId?: string | number | null
  replyMessageId?: string | number | null
}

/** 28 `reply`: the whole reply so far — replace the bubble text, never append. */
export type MessageStreamReply = { content?: string }
/**
 * 28 `audio`: an mp3 piece. `expression` (2026-12-01): the face of the sentence this piece reads, shown when the piece
 * starts playing; null (or an old server without it) keeps the face before.
 */
export type MessageStreamAudio = { seq?: number; format?: 'mp3' | (string & {}); data?: string; expression?: ExpressionRef | null }
/** 28 `audio_end`. */
export type MessageStreamAudioEnd = { chunks?: number; complete?: boolean }

export type MateRef = { id?: number; name?: string; illustrationUrl?: string | null; myRole?: string | null }

/** 22 · 23 `relation` (intimacy, five stages). `stageProgress` is 0–100. */
export type IntimacyView = {
  stageBefore?: number
  stageAfter?: number
  stageName?: string
  stageUp?: boolean
  creditedSeconds?: number
  nextStageSeconds?: number | null
  stageProgress?: number
  unlocked?: Unlocked[]
}
export type ReferralRewardView = { amount?: number }

/** 22 · 23. */
export type ReportResponse = {
  connectionId?: number
  startedAt?: string
  endedAt?: string
  endType?: 'NORMAL' | 'AUTO_CLOSED' | 'AUTO_AWAY' | 'MINOR_LIMIT' | 'CANCELLED' | (string & {})
  connectedSeconds?: number
  presentSeconds?: number
  awaySeconds?: number
  cameraOnSeconds?: number
  /** Turns answered by the mate. */
  messageCount?: number
  returnCount?: number
  /** Strokes of the mate in this connection (the largest 21 · 22 total; 0 when none; absent on a server older than 2026-12-01). */
  tapCount?: number
  /**
   * This connection was the first with this mate (false for a cancelled one; backend 2026-12-01). The first meeting opens the
   * stage-1 world (EP.01, 50 `unlockStage` 1), so the record can say 「새 세계관이 열렸어요」. Absent on an older server.
   */
  firstMeet?: boolean
  mate?: MateRef
  relation?: IntimacyView | null
  closingLine?: string | null
  /** The closing line's pre-made voice (CDN mp3 `voice/closing/<mate code>/<n>.mp3`; backend 2026-12-01). Null when the sentence is not a recorded one. */
  closingLineAudioUrl?: string | null
  /**
   * The connection's episode and what the mate wore (same shape as 16 · 17 `episode` · `outfit`, backend #389).
   * Null on older connections started before episodes; falls back to the tab's memory of the call (call-outfit.ts).
   */
  episode?: string | null
  outfit?: OutfitView | null
  referralReward?: ReferralRewardView | null
  betaFeedbackAvailable?: boolean
}

/**
 * Front-end projection of a settlement for the record screens (not a wire type): `stageProgress` is 0–1 here.
 * Built from `IntimacyView` (22 · 23) or 37 `relation` by `adapters.settlement`.
 */
export type StudySettlement = {
  stage?: number
  stageName?: string
  previousStageName?: string
  nextStageName?: string
  /** Seconds to the next stage (server `nextStageSeconds`). */
  nextLevelSeconds?: number
  /** 0–1. */
  stageProgress?: number
  stageSeconds?: number
  stageTargetSeconds?: number
  /** The stage went up in this connection (server `stageUp`). */
  levelUp?: boolean
  levelBefore?: number
  levelAfter?: number
  pointsBefore?: number
  pointsAfter?: number
}

export type FeedbackRequest = {
  kind: 'RATING' | 'BUG' | 'SUGGESTION'
  /** RATING: 1–4. */
  score?: number
  /** BUG · SUGGESTION: required, ≤ 1,000 chars. */
  text?: string
  connectionId?: number
}
export type FeedbackCreated = { feedbackId?: number }

// ── Chat room (32, 40, 41, 47) ────────────────────────────────────────────────────────────

/** 32 `trigger`: what made a mate line she said first (backend #353 · #354): the greeting, quiet talk, away (twice) and back. */
export type ChatTrigger = 'GREETING' | 'IDLE' | 'AWAY' | 'AWAY_2' | 'RETURN'
export type ChatMessage = {
  /** Same for the user's line and its reply; the path value of 40 · 41. A line she said first may come without one. */
  requestId?: string | null
  /** The line's own id (backend #353 · #354): the path value of 55 (delete). Number or string; kept as a string. */
  messageId?: string | number | null
  /** Set on a line the mate said first (`GREETING` · `IDLE` · `AWAY` · `AWAY_2` · `RETURN`); null on a user's line or a reply. An unknown string is a plain line. */
  trigger?: ChatTrigger | (string & {}) | null
  sender?: 'USER' | 'MATE'
  content?: string
  inputType?: 'TEXT' | 'QUICK' | 'VOICE' | null
  rating?: 'UP' | 'DOWN' | null
  createdAt?: string
  connectionId?: number
}
export type ChatRoomResponse = { messages?: ChatMessage[]; nextCursor?: string | null }
export type MessageRatingRequest = { rating: 'UP' | 'DOWN' | null }
export type MessageReportReason = 'INAPPROPRIATE' | 'VIOLENT' | 'OUT_OF_CHARACTER' | 'OTHER'
export type MessageReportRequest = { reason: MessageReportReason; detail?: string }
export type MessageReportResponse = { reportId?: number }

// ── Credits · referrals (33–36, 39) ───────────────────────────────────────────────────────

export type CreditSummaryResponse = Credits & {
  /** Used today (from midnight). */
  todayUsed?: number
  /** Invitation rewards received. */
  invitedFriends?: number
}
export type CreditTransactionFilter = 'ALL' | 'ATTENDANCE' | 'USE' | 'INVITE'
/** 34 `items[]` — the real shape (credit/dto/CreditTransactionsResponse.java); OpenAPI shows the notification `Item`. */
export type CreditTransaction = {
  id?: number
  type?: 'ATTENDANCE' | 'INVITE' | 'USE' | 'EXPIRE' | 'REFUND' | 'BUSINESS' | (string & {})
  title?: string
  /** + granted, − used or expired. */
  change?: number
  balanceAfter?: number
  createdAt?: string
}
export type CreditTransactionsResponse = { items?: CreditTransaction[]; nextCursor?: string | null }

export type ReferralFriend = {
  nickname?: string | null
  status?: 'JOINED' | 'QUALIFIED' | (string & {})
  rewarded?: boolean
  joinedAt?: string
}
export type ReferralStatus = {
  code?: string
  /** `https://capsule.ai.kr/i/<code>` (server setting). */
  link?: string
  rewardedCount?: number
  maxRewards?: number
  rewardedCredits?: number
  friends?: ReferralFriend[]
  canEnterCode?: boolean
  codeInputDeadline?: string | null
}
export type EnterReferralRequest = { code: string; deviceHash: string }

/**
 * 52 `GET /api/attendance` (deployed 2026-11-29; OpenAPI `AttendanceResponse`). Before it the app read attendance from
 * 34 `ATTENDANCE` items and the `attendanceGrantedNow` flag (attendance-source.ts `credits`, kept to switch back).
 */
export type AttendanceStatusResponse = {
  checkedToday?: boolean
  /** Days filled in the line, 0 (none yet) to `cycleLength`. */
  cycleDay?: number
  /** Days in the line, the server's setting (14 for the beta); absent → the app's `CYCLE_DAYS`. */
  cycleLength?: number
  totalDays?: number
  rewardPerDay?: number
}
/**
 * 53 `POST /api/attendance/check-in` (201; OpenAPI `CheckInResponse`). 409 `ALREADY_CHECKED_IN` when today is done,
 * `ATTENDANCE_COMPLETED` once every day of the line is filled (nothing more is granted).
 */
export type AttendanceCheckInResponse = {
  granted?: number
  /** Days filled after this check-in. */
  cycleDay?: number
  credits?: CreditSummaryResponse
}
/** 36 · 39. */
export type ReferralEntered = { inviterNickname?: string; rewardOnFirstConnection?: number }

// ── Records · my mates (37, 38) ───────────────────────────────────────────────────────────

export type MateRelation = {
  stage?: number
  stageName?: string
  nextStageName?: string | null
  nextStageSeconds?: number | null
  /** 0–100. */
  stageProgress?: number
}
export type MateUnlock = {
  id?: number
  type?: 'EXPRESSION' | 'VOICE_LINE' | (string & {})
  title?: string
  unlockStage?: number
  unlockStageName?: string
  expressionName?: string | null
  assetUrl?: string | null
  unlocked?: boolean
  /** Not in the 11-25 document; read when sent (세계관, mate-worlds.ts). */
  unlockedAt?: string | null
}
/** 37 `recent[]` (the real shape; OpenAPI merged it with 38's). */
export type MyMateRecent = {
  connectionId?: number
  endedAt?: string
  presentSeconds?: number
  connectedSeconds?: number
  /** Requested from the backend (not sent yet): the real start, which decides the connection's day (from midnight Seoul). */
  startedAt?: string
}
export type MyMate = {
  id?: number
  name?: string
  cardImageUrl?: string | null
  firstMetAt?: string
  lastConnectedAt?: string
  connectionCount?: number
  totalPresentSeconds?: number
  totalConnectedSeconds?: number
  relation?: MateRelation
  unlocks?: MateUnlock[]
  recent?: MyMateRecent[]
}
export type MyMatesResponse = { mates?: MyMate[] }

export type RecordsRange = 'WEEK' | 'MONTH' | 'YEAR'
export type RecordBucket = {
  key?: string
  presentSeconds?: number
  connectedSeconds?: number
  /** Not sent yet (requested from the backend): the number of connections of that bucket's day. Read when sent. */
  connectionCount?: number
}
export type RecordMateSummary = {
  mateId?: number
  name?: string
  presentSeconds?: number
  connectedSeconds?: number
  connectionCount?: number
  stage?: number
}
/** 38 `recent[]` (OpenAPI `Recent`). */
export type RecordRecent = MyMateRecent & { mateId?: number; mateName?: string }
export type RecordsResponse = {
  from?: string
  to?: string
  totalPresentSeconds?: number
  totalConnectedSeconds?: number
  connectedDays?: number
  connectionCount?: number
  buckets?: RecordBucket[]
  mates?: RecordMateSummary[]
  recent?: RecordRecent[]
}

/**
 * 54 `connections[]` (2026-12-01): one ended connection of a minute or more. The real shape, checked in production —
 * the OpenAPI document shows the episode `Item` (code · title …) here, a name clash.
 */
export type ConnectionListItem = {
  connectionId?: number
  mateId?: number
  mateName?: string | null
  startedAt?: string
  endedAt?: string
  connectedSeconds?: number
  presentSeconds?: number
}
/** 54 answer: newest start first; `nextCursor` null on the last page. */
export type ConnectionListResponse = { connections?: ConnectionListItem[]; nextCursor?: string | number | null }
/** 54 query, every key optional: `date` (`YYYY-MM-DD`, a day from midnight Seoul) or `from`·`to`; `cursor` from the page before. */
export type ConnectionListQuery = { mateId?: number; date?: string; from?: string; to?: string; cursor?: string | null; size?: number }
