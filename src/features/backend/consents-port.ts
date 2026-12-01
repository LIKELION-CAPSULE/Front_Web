import type { ApiClient } from '../../shared/api/client.ts'
import type { ConsentItem } from '../../shared/api/types.ts'
import type { ConsentRecord, ConsentsPort } from '../auth/account-consents.ts'
import { getConsents, putConsent } from './server-api.ts'

type Client = Pick<ApiClient, 'request'>

/** One server item → the record the UI uses; an item without a code is not usable. */
export function consentRecord(item: ConsentItem | null | undefined): ConsentRecord | null {
  const code = typeof item?.code === 'string' ? item.code.trim() : ''
  if (!item || !code) return null
  const iso = (value: unknown) => typeof value === 'string' && value && Number.isFinite(Date.parse(value)) ? value : undefined
  const agreedAt = iso(item.agreedAt), withdrawnAt = iso(item.withdrawnAt)
  return {
    code,
    agreed: item.agreed === true,
    ...(agreedAt ? { agreedAt } : {}),
    ...(withdrawnAt ? { withdrawnAt } : {}),
    ...(typeof item.termVersionId === 'number' ? { termVersionId: item.termVersionId } : {}),
  }
}

/**
 * The consents API adapter — the only place that knows its shape. The contract is the proposal of PR #247 /
 * docs/BACKEND_API.md §7 (`GET /me/consents`, `PUT /me/consents/{code}`); when the real contract arrives, change this
 * file (and `ConsentItem` in shared/api/types.ts) and nothing else.
 */
export function createServerConsentsPort(client: Client): ConsentsPort {
  return {
    load: async () => {
      const response = await getConsents(client)
      return (Array.isArray(response?.consents) ? response.consents : []).flatMap(item => consentRecord(item) ?? [])
    },
    set: async (code, agreed, termVersionId) => {
      const item = await putConsent(client, code, agreed ? { agreed: true, termVersionId } : { agreed: false })
      // A reply without the record (e.g. 204) is taken as done; the time then comes with the next read.
      return consentRecord(item) ?? { code, agreed, ...(agreed ? { termVersionId } : {}) }
    },
  }
}
