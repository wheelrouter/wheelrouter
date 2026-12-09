import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('#/lib/api-keys.server', () => ({
  findUserIdByApiKey: vi.fn(),
}))

const { findUserIdByApiKey } = vi.mocked(await import('#/lib/api-keys.server'))
const {
  handleAudioSpeechApiPost,
  handleAudioTranscriptionsApiPost,
  validateSpeechRequestBodyForTest,
  validateTranscriptionRequestBodyForTest,
} = await import('#/lib/ai/audio-api.server')

describe('Audio API compatibility', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('validates the official speech request fields', () => {
    const result = validateSpeechRequestBodyForTest({
      input: 'Hello world',
      model: 'elevenlabs/eleven-turbo-v2',
      response_format: 'pcm',
      speed: 1,
      voice: 'alloy',
    })

    expect(result).toMatchObject({
      input: 'Hello world',
      model: 'elevenlabs/eleven-turbo-v2',
      response_format: 'pcm',
      speed: 1,
      voice: 'alloy',
    })
  })

  it('rejects invalid speech response formats', async () => {
    const result = validateSpeechRequestBodyForTest({
      input: 'Hello world',
      model: 'elevenlabs/eleven-turbo-v2',
      response_format: 'wav',
      voice: 'alloy',
    })

    expect(result).toBeInstanceOf(Response)
    const body = await (result as Response).json()

    expect((result as Response).status).toBe(400)
    expect(body.error).toMatchObject({
      code: 'invalid_response_format',
      param: 'response_format',
    })
  })

  it('validates the official transcription request fields', () => {
    const result = validateTranscriptionRequestBodyForTest({
      input_audio: {
        data: 'UklGRiQA',
        format: 'wav',
      },
      language: 'en',
      model: 'openai/whisper-large-v3',
      temperature: 0,
    })

    expect(result).toMatchObject({
      input_audio: {
        data: 'UklGRiQA',
        format: 'wav',
      },
      language: 'en',
      model: 'openai/whisper-large-v3',
      temperature: 0,
    })
  })

  it('authenticates and returns stable 501 responses while adapters are uncertified', async () => {
    mockApiKey()

    const speech = await handleAudioSpeechApiPost(
      jsonRequest('/audio/speech', {
        input: 'Hello world',
        model: 'elevenlabs/eleven-turbo-v2',
        voice: 'alloy',
      }),
    )
    const transcription = await handleAudioTranscriptionsApiPost(
      jsonRequest('/audio/transcriptions', {
        input_audio: { data: 'UklGRiQA', format: 'wav' },
        model: 'openai/whisper-large-v3',
      }),
    )

    expect(speech.status).toBe(501)
    expect((await speech.json()).error.code).toBe('unsupported_openrouter_endpoint')
    expect(transcription.status).toBe(501)
    expect((await transcription.json()).error.code).toBe(
      'unsupported_openrouter_endpoint',
    )
  })
})

function jsonRequest(path: string, body: Record<string, unknown>) {
  return new Request(`https://gateway.example${path}`, {
    body: JSON.stringify(body),
    headers: {
      authorization: 'Bearer sk-agw_test',
      'content-type': 'application/json',
    },
    method: 'POST',
  })
}

function mockApiKey() {
  findUserIdByApiKey.mockResolvedValue({
    allowedModels: [],
    apiKeyId: 'key_audio',
    apiKeyHash: 'hash_audio',
    apiKeyName: 'Audio key',
    creatorUserId: 'user_123',
    budgetResetInterval: 'monthly',
    canManageKeys: false,
    expiresAt: null,
    includeByokUsageInLimits: true,
    lastUsedAt: null,
    monthlyBudgetMicroUsd: null,
    requestsPerMinute: 1000,
    userId: 'user_123',
    workspaceId: null,
  })
}
