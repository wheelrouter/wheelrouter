import { describe, expect, it } from 'vitest'

import {
  API_ERROR_CODES,
  apiErrorResponse,
  readJsonBody,
  unauthorizedResponse,
  readOptionalFiniteNumber,
  readOptionalQueryString,
  readJsonObjectBody,
  readRequiredString,
  requireSameOriginMutation,
} from '#/lib/http-json'

describe('HTTP JSON helpers', () => {
  it('reads valid JSON request bodies', async () => {
    const parsed = await readJsonBody<{ ok: boolean }>(
      new Request('https://example.test/api', {
        body: JSON.stringify({ ok: true }),
        method: 'POST',
      }),
    )

    expect(parsed).toEqual({ body: { ok: true }, ok: true })
  })

  it('returns stable API errors for invalid JSON request bodies', async () => {
    const parsed = await readJsonBody<{ ok: boolean }>(
      new Request('https://example.test/api', {
        body: '{',
        method: 'POST',
      }),
    )

    expect(parsed.ok).toBe(false)

    if (!parsed.ok) {
      expect(parsed.response.status).toBe(400)
      await expect(parsed.response.json()).resolves.toEqual({
        code: 'invalid_json',
        error: 'Request body must be valid JSON.',
      })
    }
  })

  it('requires JSON object bodies for control-plane mutations', async () => {
    const parsed = await readJsonObjectBody(
      new Request('https://example.test/api', {
        body: 'null',
        method: 'PATCH',
      }),
    )

    expect(parsed.ok).toBe(false)

    if (!parsed.ok) {
      expect(parsed.response.status).toBe(400)
      await expect(parsed.response.json()).resolves.toEqual({
        code: 'invalid_request',
        error: 'Request body must be a JSON object.',
      })
    }
  })

  it('returns typed object bodies for valid control-plane mutations', async () => {
    const parsed = await readJsonObjectBody<{ amountUsd: number }>(
      new Request('https://example.test/api', {
        body: JSON.stringify({ amountUsd: 10 }),
        method: 'POST',
      }),
    )

    expect(parsed).toEqual({ body: { amountUsd: 10 }, ok: true })
  })

  it('builds stable control-plane API error responses', async () => {
    const response = apiErrorResponse(
      API_ERROR_CODES.missingKeyId,
      'Missing key id',
      400,
    )

    // These errors are consumed by browser UI and SDK-style control-plane
    // clients, so both the HTTP status and code string are part of the contract.
    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toEqual({
      code: 'missing_key_id',
      error: 'Missing key id',
    })
  })

  it('builds stable unauthorized responses for control-plane APIs', async () => {
    const response = unauthorizedResponse()

    expect(response.status).toBe(401)
    await expect(response.json()).resolves.toEqual({
      code: 'unauthorized',
      error: 'Unauthorized',
    })
  })

  it('requires an exact same-origin header for session mutations', async () => {
    const sameOrigin = requireSameOriginMutation(
      new Request('https://gateway.example/api/generation/feedback', {
        headers: { origin: 'https://gateway.example' },
        method: 'POST',
      }),
    )
    expect(sameOrigin).toBeNull()

    for (const origin of [null, 'https://attacker.example']) {
      const response = requireSameOriginMutation(
        new Request('https://gateway.example/api/generation/feedback', {
          headers: origin ? { origin } : undefined,
          method: 'POST',
        }),
      )
      expect(response?.status).toBe(403)
      await expect(response?.clone().json()).resolves.toEqual({
        code: 'invalid_origin',
        error: 'Mutation requests must come from the same origin.',
      })
    }
  })

  it('normalizes required string fields before handlers call storage code', async () => {
    expect(
      readRequiredString('  key_123  ', {
        code: API_ERROR_CODES.missingKeyId,
        message: 'Missing key id',
      }),
    ).toEqual({ ok: true, value: 'key_123' })

    const missing = readRequiredString('   ', {
      code: API_ERROR_CODES.missingKeyId,
      message: 'Missing key id',
    })

    expect(missing.ok).toBe(false)

    if (!missing.ok) {
      expect(missing.response.status).toBe(400)
      await expect(missing.response.json()).resolves.toEqual({
        code: 'missing_key_id',
        error: 'Missing key id',
      })
    }
  })

  it('normalizes optional query filters and numeric pagination', () => {
    expect(readOptionalQueryString('  openai  ')).toBe('openai')
    expect(readOptionalQueryString('   ')).toBeUndefined()
    expect(readOptionalQueryString(null)).toBeUndefined()
    expect(readOptionalQueryString('abcdef', 3)).toBe('abc')

    expect(readOptionalFiniteNumber(' 2 ')).toBe(2)
    expect(readOptionalFiniteNumber('')).toBeUndefined()
    expect(readOptionalFiniteNumber('later')).toBeUndefined()
    expect(readOptionalFiniteNumber(null)).toBeUndefined()
  })
})
