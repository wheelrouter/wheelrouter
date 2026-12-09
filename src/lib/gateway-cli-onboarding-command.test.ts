import { describe, expect, it, vi } from 'vitest'

import { runGatewayCli } from '../../scripts/ai-gateway-cli'

const environment = {
  AI_GATEWAY_API_KEY: 'private-onboarding-cli-key-never-print',
  AI_GATEWAY_BASE_URL: 'http://127.0.0.1:3000/v1',
}

function readinessResponse() {
  return {
    object: 'personal_user_onboarding_readiness',
    api_keys: { active_count: 1, has_active_key: true, latest_key_id: 'key_private' },
    credits: { balance_micro_usd: 5_000_000, has_positive_balance: true },
    default_workspace: { id: 'workspace_private', name: 'Private', ready: true, slug: 'private' },
    first_success_smoke: { request_headers: { authorization: 'Bearer private' } },
    next_best_action: { code: 'run_playground', href: '/playground' },
    provider_runtime: {
      configured_providers: ['openai'],
      missing_providers: [
        'anthropic',
        'deepseek',
        'gemini',
        'groq',
        'mistral',
        'moonshotai',
        'openrouter',
        'together',
        'xai',
      ],
      recommended_provider: 'openai',
      total_configured: 1,
      total_supported: 10,
    },
    recommended_model: { id: 'openai/gpt-5-mini', name: 'GPT-5 mini', provider: 'openai' },
    status: 'ready',
    steps: [
      { blocker_code: null, key: 'account_workspace', ready: true },
      { blocker_code: null, key: 'credits', ready: true },
      { blocker_code: null, key: 'api_key', ready: true },
      { blocker_code: null, key: 'provider_runtime', ready: true },
      { blocker_code: null, key: 'recommended_model', ready: true },
    ],
    user: { email: 'private@example.com', id: 'user_private', name: 'Private' },
  }
}

describe('gateway CLI onboarding and Chat capability commands', () => {
  it.each([
    ['onboarding-readiness', '/api/onboarding/readiness'],
    ['onboarding-state', '/api/onboarding/state'],
  ] as const)('reads a safe %s projection', async (command, path) => {
    const readiness = readinessResponse()
    const response = command === 'onboarding-state'
      ? {
          ...readiness,
          object: 'user_onboarding_state',
          accountType: 'individual',
          completedAt: null,
          currentStep: 4,
          onboardingKeyId: 'key_private',
          paymentMethodConfigured: true,
          readiness,
          userId: 'user_private',
        }
      : readiness
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe(`http://127.0.0.1:3000${path}`)
      return Response.json(response)
    }) as unknown as typeof fetch

    const result = await runGatewayCli({ args: [command], environment, fetchImpl })

    expect(result.exitCode).toBe(0)
    expect(JSON.stringify(result)).not.toMatch(
      /private@example|user_private|key_private|authorization|default_workspace/,
    )
  })

  it('reads bounded capability state without free-text reasons', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe('http://127.0.0.1:3000/api/chat/capabilities')
      return Response.json({
        artifactCreation: {
          available: false,
          endpoint: null,
          reason: 'private runtime details',
          reasonCode: 'artifact_runtime_unconfigured',
          requirements: ['artifact_runtime', 'artifact_persistence', 'trusted_artifact_download'],
          status: 'unavailable',
        },
        imageGeneration: {
          available: false,
          endpoint: '/images',
          reason: 'private adapter details',
          reasonCode: 'image_adapter_unconfigured',
          requirements: ['production_image_adapter', 'image_pricing', 'image_usage_ledger'],
          status: 'planned',
        },
        object: 'chat_creation_capabilities',
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({ args: ['chat-capabilities'], environment, fetchImpl })

    expect(result.exitCode).toBe(0)
    expect(result.output).toEqual(expect.objectContaining({ object: 'chat_creation_capabilities' }))
    expect(JSON.stringify(result)).not.toContain('private')
  })
})
