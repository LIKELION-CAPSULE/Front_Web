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
    ...(typeof item.latestTermVersionId === 'number' ? { latestTermVersionId: item.latestTermVersionId } : {}),
  }
}

/**
 * The consents API adapter (56 · 57: `GET /me/consents`, `PUT /me/consents/{code}`, deployed 2026-12-02) —
 * the only place that knows its wire shape.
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
