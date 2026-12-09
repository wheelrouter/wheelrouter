import { describe, expect, it, vi } from 'vitest'

import { requestBillingJson } from '#/lib/billing-request.client'

describe('requestBillingJson', () => {
  it('returns typed JSON for successful Billing responses', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({ status: 'succeeded' }),
    )

    await expect(
      requestBillingJson<{ status: string }>('/api/billing/test', undefined, request),
    ).resolves.toEqual({ data: { status: 'succeeded' }, ok: true })
  })

  it('preserves nested API errors for localized action recovery', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({ error: { message: 'Request rejected' } }, { status: 409 }),
    )

    await expect(
      requestBillingJson('/api/billing/test', undefined, request),
    ).resolves.toEqual({ error: 'Request rejected', ok: false })
  })

  it.each([
    ['network failure', vi.fn<typeof fetch>().mockRejectedValue(new Error('offline'))],
    ['non-JSON response', vi.fn<typeof fetch>().mockResolvedValue(new Response('bad gateway'))],
  ])('fails safely on %s', async (_case, request) => {
    await expect(
      requestBillingJson('/api/billing/test', undefined, request),
    ).resolves.toEqual({ error: null, ok: false })
  })
})
