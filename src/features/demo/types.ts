
export type TierId = 'basic' | 'standard' | 'premium' | 'special'
export type AvatarSettings = {
  hair: number
  outfit: number
  appearance: number
  background: number
}
export type Profile = {
  userId?: number
  profileImage?: string
  avatarId?: number
  name: string
  loggedIn: boolean
  onboarded: boolean
  avatar: AvatarSettings
}
export type LedgerEntry = {
  id: string
  at: number
  description: string
  kind: 'charge' | 'use' | 'bonus' | 'payment'
  change: number
  balance: number
  amount?: number
}
export type Pass = { name: string; expiresAt: number; premiumDay: string | null }
export type FocusTotals = { observedMs: number; focusedMs: number; returns: number }
export type StudyRecord = {
  /** DUMMY_API:history — sample history or a locally simulated study. */
  dataSource?: 'dummy'
  serverReport?: import('../../shared/api/types.ts').ReportResponse
  /** Camera measurement, kept separately from the server's presence-based settlement. */
  cameraFocus?: FocusTotals
  roomName?: string
  characterName?: string
  /** Absent on legacy/sample records. Zero means no valid camera measurement. */
  observedSeconds?: number
  targetSeconds?: number
  id: string
  roomId: string
  characterIds: string[]
  tier: TierId
  startedAt: number
  endedAt: number
  studySeconds: number
  focusSeconds: number
  awaySeconds: number
  returns: number
  completed: boolean
  automatic: boolean
}
export type ActiveSession = {
  /** Launch mate slug for the new connection surface; old session snapshots omit it. */
  mateId?: string
  serverSession?: boolean
  serverOffsetMs?: number
  presenceKnown?: boolean
  /** Legacy local studies only (dummy state). */
  initialAwaySeconds?: number
  /** API 17 resume: the last heartbeat totals the measurement continues from (connected time is `studySeconds`). */
  initialTotals?: { presentSeconds: number; cameraOnSeconds: number; pipSeconds: number }
  focus?: FocusTotals
  targetSeconds?: number
  id: string
  roomId: string
  characterIds: string[]
  tier: TierId
  paidCredits: number
  phase: 'study' | 'break'
  elapsedMs: number
  runningSince: number | null
  /** Cumulative study total at the last rest; retained while continuing the same session. */
  studySeconds: number
  startedAt: number
  camera: boolean
}
export type Memory = {
  id: string
  kind: '시험' | '목표' | '약속'
  title: string
  date: string
  time: string
}
export type Message = {
  /** Pending streamed lines stay in memory until the server confirms the completed reply. */
  delivery?: 'pending' | 'confirmed'
  requestId?: string
  /** The server's id of this line (32 `messageId`): what 55 deletes. Absent on a line only this browser has. */
  messageId?: string
  /** The line is one the mate said first (32 `trigger`): shown as a side bubble with its label, not as a reply. */
  trigger?: 'GREETING' | 'IDLE' | 'AWAY' | 'AWAY_2' | 'RETURN'
  id: string
  createdAt?: number
  sessionId: string
  characterId: string
  sender: 'user' | 'character'
  text: string
  voice: boolean
}
export type Gift = {
  id: string
  characterId: string
  productId: string
  name: string
  at: number
  reply: string
  voice: boolean
}
export type DemoState = {
  version: 1
  profile: Profile
  /** Independent 0–100 backend scores. Missing entries have no decided initial value. */
  affection?: Record<string, number>
  firstVisit: boolean
  credits: number
  ledger: LedgerEntry[]
  pass: Pass | null
  cameraChecked: boolean
  cameraEnabled: boolean
  examPromptedRooms: string[]
  records: StudyRecord[]
  activeSession: ActiveSession | null
  latestRecordId: string | null
  memories: Memory[]
  scheduleSampleVersion?: number
  messages: Message[]
  gifts: Gift[]
  chatUsage: { day: string; used: number }
  savedRooms: string[]
}
