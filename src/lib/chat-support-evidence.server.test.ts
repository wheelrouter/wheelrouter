import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getGenerationForCurrentUser: vi.fn(),
  recordSupportActionLogForRequest: vi.fn(),
}))

vi.mock('#/lib/usage.server', () => ({
  getGenerationForCurrentUser: mocks.getGenerationForCurrentUser,
}))

vi.mock('#/lib/support-action-log.server', () => ({
  recordSupportActionLogForRequest: mocks.recordSupportActionLogForRequest,
}))

import { recordChatSupportEvidenceForRequest } from '#/lib/chat-support-evidence.server'

const request = new Request('https://gateway.example/api/chat/support-evidence', {
  method: 'POST',
})

const firstSuccess = {
  endpoint: '/v1/chat/completions',
  model: 'openai/gpt-4.1-mini',
  response_id: 'gen_owned_success',
  room_id: 'room_123',
  support_kind: 'first_success',
}

describe('recordChatSupportEvidenceForRequest', () => {
  beforeEach(() => {
    mocks.getGenerationForCurrentUser.mockReset()
    mocks.recordSupportActionLogForRequest.mockReset()
    mocks.recordSupportActionLogForRequest.mockResolvedValue({ id: 'log_123' })
  })

  it('requires a generation id for first-success evidence', async () => {
    const response = await recordChatSupportEvidenceForRequest(request, {
      ...firstSuccess,
      response_id: undefined,
    })

    expect(response).toBeInstanceOf(Response)
    expect((response as Response).status).toBe(400)
    expect(mocks.getGenerationForCurrentUser).not.toHaveBeenCalled()
    expect(mocks.recordSupportActionLogForRequest).not.toHaveBeenCalled()
  })

  it('rejects a generation that is not owned by the current user', async () => {
    mocks.getGenerationForCurrentUser.mockResolvedValue(null)

    const response = await recordChatSupportEvidenceForRequest(request, firstSuccess)

    expect(response).toBeInstanceOf(Response)
    expect((response as Response).status).toBe(404)
    expect(mocks.recordSupportActionLogForRequest).not.toHaveBeenCalled()
  })

  it('preserves the session unauthorized response', async () => {
    mocks.getGenerationForCurrentUser.mockRejectedValue(
      new Response('Unauthorized', { status: 401 }),
    )

    const response = await recordChatSupportEvidenceForRequest(request, firstSuccess)

    expect(response).toBeInstanceOf(Response)
    expect((response as Response).status).toBe(401)
    expect(mocks.recordSupportActionLogForRequest).not.toHaveBeenCalled()
  })

  it('rejects a failed generation', async () => {
    mocks.getGenerationForCurrentUser.mockResolvedValue(
      generationFact({ status: 'error', status_code: 502 }),
    )

    const response = await recordChatSupportEvidenceForRequest(request, firstSuccess)

    expect(response).toBeInstanceOf(Response)
    expect((response as Response).status).toBe(409)
    expect(mocks.recordSupportActionLogForRequest).not.toHaveBeenCalled()
  })

  it('rejects a generation with a different model', async () => {
    mocks.getGenerationForCurrentUser.mockResolvedValue(
      generationFact({ model: 'anthropic/claude-sonnet-4' }),
    )

    const response = await recordChatSupportEvidenceForRequest(request, firstSuccess)

    expect(response).toBeInstanceOf(Response)
    expect((response as Response).status).toBe(409)
    expect(mocks.recordSupportActionLogForRequest).not.toHaveBeenCalled()
  })

  it('rejects a generation record with a different id', async () => {
    mocks.getGenerationForCurrentUser.mockResolvedValue(
      generationFact({ id: 'gen_different' }),
    )

    const response = await recordChatSupportEvidenceForRequest(request, firstSuccess)

    expect(response).toBeInstanceOf(Response)
    expect((response as Response).status).toBe(409)
    expect(mocks.recordSupportActionLogForRequest).not.toHaveBeenCalled()
  })

  it('rejects a completion without server execution evidence', async () => {
    mocks.getGenerationForCurrentUser.mockResolvedValue(
      generationFact({
        provider_request_id: null,
        tokens_total: 0,
      }),
    )

    const response = await recordChatSupportEvidenceForRequest(request, firstSuccess)

    expect(response).toBeInstanceOf(Response)
    expect((response as Response).status).toBe(409)
    expect(mocks.recordSupportActionLogForRequest).not.toHaveBeenCalled()
  })

  it('records verified evidence only for a successful owned completion', async () => {
    mocks.getGenerationForCurrentUser.mockResolvedValue(generationFact())

    const receipt = await recordChatSupportEvidenceForRequest(request, firstSuccess)

    expect(receipt).not.toBeInstanceOf(Response)
    expect(receipt).toMatchObject({
      action_log_id: 'log_123',
      evidence_kind: 'first_success',
      object: 'chat_support_evidence_receipt',
    })
    expect(mocks.recordSupportActionLogForRequest).toHaveBeenCalledWith(
      request,
      expect.objectContaining({ auditVerificationStatus: 'verified' }),
    )
  })

  it('keeps failure recovery receipts available without a generation lookup', async () => {
    const receipt = await recordChatSupportEvidenceForRequest(request, {
      endpoint: '/v1/chat/completions',
      model: 'openai/gpt-4.1-mini',
      room_id: 'room_failed',
      support_kind: 'failure',
    })

    expect(receipt).not.toBeInstanceOf(Response)
    expect(mocks.getGenerationForCurrentUser).not.toHaveBeenCalled()
    expect(mocks.recordSupportActionLogForRequest).toHaveBeenCalledWith(
      request,
      expect.objectContaining({ auditVerificationStatus: 'blocked' }),
    )
  })
})

function generationFact(
  overrides: Partial<{
    api_type: string
    cancelled: boolean
    error: string | null
    finish_reason: string | null
    id: string
    model: string
    provider_request_id: string | null
    status: string
    status_code: number
    tokens_total: number
  }> = {},
) {
  return {
    data: {
      api_type: 'completions',
      cancelled: false,
      error: null,
      finish_reason: 'stop',
      id: 'gen_owned_success',
      model: 'openai/gpt-4.1-mini',
      provider: 'openai',
      provider_request_id: 'provider_req_123',
      response_cache_source_id: null,
      status: 'success',
      status_code: 200,
      tokens_total: 12,
      ...overrides,
    },
  }
}
