import { describe, expect, it } from 'vitest'

import {
  createOpenAIErrorBody,
  openAIError,
  readBearerToken,
} from '#/lib/gateway-core/openai-compatible'
import { readOpenAIJsonObjectBody } from '#/lib/openai-compatible'

describe('OpenAI-compatible helpers', () => {
  it('reads bearer tokens from authorization headers', () => {
    expect(
      readBearerToken(
        new Request('http://localhost/v1/models', {
          headers: { authorization: 'Bearer sk-agw_test' },
        }),
      ),
    ).toBe('sk-agw_test')

    expect(
      readBearerToken(
        new Request('http://localhost/v1/models', {
          headers: { authorization: 'Basic nope' },
        }),
      ),
    ).toBeNull()
  })

  it('returns OpenAI-style error bodies', async () => {
    const response = openAIError('Missing bearer API key.', 401, 'missing_api_key')
    const body = (await response.json()) as {
      error: { code: string; message: string; type: string }
    }

    expect(response.status).toBe(401)
    expect(body.error).toEqual({
      code: 'missing_api_key',
      message: 'Missing bearer API key.',
      param: null,
      type: 'invalid_request_error',
    })
  })

  it('creates reusable OpenAI-style error bodies without a Response wrapper', () => {
    expect(
      createOpenAIErrorBody({
        code: 'provider_route_unavailable',
        message: 'No provider route is available for this request.',
      }),
    ).toEqual({
      error: {
        code: 'provider_route_unavailable',
        message: 'No provider route is available for this request.',
        param: null,
        type: 'invalid_request_error',
      },
    })
  })

  it('rejects non-object JSON bodies with the OpenAI error envelope', async () => {
    const parsed = await readOpenAIJsonObjectBody(
      new Request('http://localhost/v1/messages', {
        body: '[]',
        method: 'POST',
      }),
    )

    expect(parsed.ok).toBe(false)
    if (!parsed.ok) {
      expect(parsed.response.status).toBe(400)
      await expect(parsed.response.json()).resolves.toEqual({
        error: {
          code: 'invalid_request',
          message: 'Request body must be a JSON object.',
          param: null,
          type: 'invalid_request_error',
        },
      })
    }
  })
})
