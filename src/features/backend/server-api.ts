import type { ApiClient } from '../../shared/api/client.ts'
import type {
  AttendanceCheckInResponse, AttendanceStatusResponse, ChatRoomResponse, ConsentItem, ConsentsResponse, ConsentUpdateRequest, ConnectionListQuery, ConnectionListResponse, EpisodesResponse, CreditSummaryResponse, CreditTransactionFilter, CreditTransactionsResponse, EnterReferralRequest,
  FeedbackCreated, FeedbackRequest, LoginMatesResponse, MateDetailResponse, MeResponse, MessageRatingRequest,
  MessageReportRequest, MessageReportResponse, MyMatesResponse, NotificationList, RecordsRange, RecordsResponse,
  ReferralEntered, ReferralStatus, Unread, UpdateMeRequest, UserSettings, UserSettingsPatch,
} from '../../shared/api/types.ts'

/**
 * Data functions for the 11-25 API (docs/BACKEND_API.md numbers in brackets). Thin wrappers: path, method and body only;
 * callers validate what they use. The local mock (local-demo/transport.ts) answers the same paths in the same shapes.
 */
type Client = Pick<ApiClient, 'request'>

function query(values: Record<string, string | number | undefined | null>) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(values)) if (value !== undefined && value !== null && value !== '') search.set(key, String(value))
  return search.size ? `?${search}` : ''
}
const segment = (value: string | number) => encodeURIComponent(String(value))

// ── Account ──
/** [8] Also grants the day's attendance credits. */
export const getMe = (client: Client) => client.request<MeResponse>('/me')
/** [10] Only the fields sent are changed. */
export const updateMe = (client: Client, body: UpdateMeRequest) => client.request<MeResponse>('/me', { method: 'PATCH', body })
/** [29] */
export const getSettings = (client: Client) => client.request<UserSettings>('/me/settings')
/** [30] Only the keys sent; `null` restores the default. Returns all seven. */
export const updateSettings = (client: Client, body: UserSettingsPatch) => client.request<UserSettings>('/me/settings', { method: 'PATCH', body })

/** [56] This account's agreements (docs/BACKEND_API.md §7). Use consents-port.ts. */
export const getConsents = (client: Client) => client.request<ConsentsResponse>('/me/consents')
/** [57] Withdraw or agree again to an optional term; a required term is refused (400 `TERMS_REQUIRED`). */
export const putConsent = (client: Client, code: string, body: ConsentUpdateRequest) =>
  client.request<ConsentItem>(`/me/consents/${segment(code)}`, { method: 'PUT', body })

// ── Mates ──
/** [31] */
export const getMateDetail = (client: Client, mateId: number) => client.request<MateDetailResponse>(`/mates/${segment(mateId)}`)
/** [48] Public (no login); 5-minute public cache upstream. */
export const getLoginMates = (client: Client) => client.request<LoginMatesResponse>('/login-mates', { auth: false })
/** [37] Mates connected at least once, last connected first. */
export const getMyMates = (client: Client) => client.request<MyMatesResponse>('/mates/me')
/** [50] The mate's episodes (scenes): lock state, background · outfit previews, the one the next connection uses. */
export const getMateEpisodes = (client: Client, mateId: number) => client.request<EpisodesResponse>(`/mates/${segment(mateId)}/episodes`)
/**
 * [51] The episode the mate's next connection uses (`EP02`); answers 50's shape. Requested 2026-12-03: any open episode;
 * today's server takes one only once all are open (409 `EPISODE_LOCKED`).
 */
export const selectMateEpisode = (client: Client, mateId: number, code: string) =>
  client.request<EpisodesResponse>(`/mates/${segment(mateId)}/episode`, { method: 'PUT', body: { code } })
/** [46] '알림 받기' for a coming-soon mate (204). */
export const requestMateAlert = (client: Client, mateId: number) => client.request<null>(`/mates/${segment(mateId)}/alert`, { method: 'POST' })

// ── Chat room ──
/** [32] Newest first; `size` 1–50 (default 20). */
export const getChatRoom = (client: Client, mateId: number, page: { cursor?: string | null; size?: number } = {}) =>
  client.request<ChatRoomResponse>(`/mates/${segment(mateId)}/messages${query({ cursor: page.cursor, size: page.size })}`)
/** [47] 204. Hides the chat room and deletes memory; intimacy, unlocks and credits stay. 409 `CONNECTION_IN_PROGRESS`. */
export const resetConversation = (client: Client, mateId: number) => client.request<null>(`/mates/${segment(mateId)}/conversation/reset`, { method: 'POST' })
/** [55] `messageId` of a line of 32. 204 (an already deleted one too); another mate's or someone else's: 404 `MESSAGE_NOT_FOUND`. */
export const deleteChatMessage = (client: Client, mateId: number, messageId: string) =>
  client.request<null>(`/mates/${segment(mateId)}/messages/${segment(messageId)}`, { method: 'DELETE' })
/** [40] `requestId` of the mate's reply. 204. `null` cancels. */
export const rateMessage = (client: Client, requestId: string, rating: MessageRatingRequest['rating']) =>
  client.request<null>(`/messages/${segment(requestId)}/rating`, { method: 'PUT', body: { rating } satisfies MessageRatingRequest })
/** [41] 201. `detail` is required for `OTHER` (≤ 300). 409 `ALREADY_REPORTED`. */
export const reportMessage = (client: Client, requestId: string, body: MessageReportRequest) =>
  client.request<MessageReportResponse>(`/messages/${segment(requestId)}/report`, { method: 'POST', body })

// ── Credits · referrals ──
/** [33] */
export const getCredits = (client: Client) => client.request<CreditSummaryResponse>('/credits')
/** [34] Newest first. */
export const getCreditTransactions = (client: Client, page: { filter?: CreditTransactionFilter; cursor?: string | null; size?: number } = {}) =>
  client.request<CreditTransactionsResponse>(`/credits/transactions${query({ filter: page.filter, cursor: page.cursor, size: page.size })}`)
/** [35] */
export const getMyReferral = (client: Client) => client.request<ReferralStatus>('/referrals/me')
/** [36] Within 7 days of signup, once. 201. */
export const enterReferral = (client: Client, body: EnterReferralRequest) => client.request<ReferralEntered>('/referrals', { method: 'POST', body })
/** [39] Public (no login). 404 `REFERRAL_CODE_NOT_FOUND`. Does not check own code, the 7 days or an earlier entry. */
export const checkReferral = (client: Client, code: string) => client.request<ReferralEntered>(`/referrals/${segment(code.trim())}`, { auth: false })

// ── Attendance (52 · 53, deployed 2026-11-29; the source is attendance-source.ts) ──
/** Today's check-in and the 14-day line (`cycleLength`). */
export const getAttendance = (client: Client) => client.request<AttendanceStatusResponse>('/attendance')
/** Grants today's 1,500. 201 with the new credit summary; 409 `ALREADY_CHECKED_IN` or `ATTENDANCE_COMPLETED`. */
export const checkInAttendance = (client: Client) => client.request<AttendanceCheckInResponse>('/attendance/check-in', { method: 'POST' })

// ── Records ──
/** [38] `range` is required; `date` is `YYYY-MM-DD` (default: today, from midnight KST). */
export const getRecords = (client: Client, input: { range: RecordsRange; date?: string; mateId?: number }) =>
  client.request<RecordsResponse>(`/records${query({ range: input.range, date: input.date, mateId: input.mateId })}`)

/**
 * [54] Ended connections of a minute or more, newest start first (2026-12-01). Every key is optional: `mateId`, `date`
 * (`YYYY-MM-DD`, a day from midnight Seoul) or `from`·`to`, `cursor` (the page before's `nextCursor`), `size`.
 */
export const getConnections = (client: Client, input: ConnectionListQuery = {}) =>
  client.request<ConnectionListResponse>(`/connections${query({ mateId: input.mateId, date: input.date, from: input.from, to: input.to, cursor: input.cursor, size: input.size })}`)

// ── Notifications · feedback · waitlist ──
/** [43] Newest first; `size` 1–50. */
export const getNotifications = (client: Client, page: { before?: number | null; size?: number } = {}) =>
  client.request<NotificationList>(`/notifications${query({ before: page.before, size: page.size })}`)
/** [44] Without ids: all. */
export const readNotifications = (client: Client, ids?: number[]) =>
  client.request<Unread>('/notifications/read', { method: 'POST', body: ids ? { ids } : {} })
/** [42] RATING once a day (409 `FEEDBACK_ALREADY_TODAY`). */
export const sendFeedback = (client: Client, body: FeedbackRequest) => client.request<FeedbackCreated>('/feedback', { method: 'POST', body })
/** [45] Public (no login). 204 even when already on the list. */
export const joinWaitlist = (client: Client, email: string) => client.request<null>('/beta/waitlist', { method: 'POST', auth: false, body: { email } })
