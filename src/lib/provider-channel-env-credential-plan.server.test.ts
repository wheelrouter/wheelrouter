import { inspect } from 'node:util'

import { describe, expect, it, vi } from 'vitest'

import {
  buildProviderChannelExecutionPlan,
  type ProviderChannelExecutionPlan,
} from './provider-channel-execution-plan.server'
import type { ProviderChannelSecretEnvironment } from './provider-channel-secret-reference.server'
import type { ProviderChannelSecretStoreReader } from './provider-channel-secret-store.server'

vi.mock('#/lib/provider-channel-routing.server', () => ({
  selectRuntimeProviderChannels: vi.fn(async () => [{
    id: 'env-channel-fixture',
    provider: 'openai',
    baseUrl: 'https://provider.example/v1',
  }]),
}))

const envName = 'SYNTHETIC_PRIVATE_CHANNEL_KEY'
const reference = `env:${envName}`

function expectPrivate(plan: ProviderChannelExecutionPlan, credential: string) {
  expect(Object.keys(plan)).toEqual(['diagnostics'])
  expect({ ...plan }).not.toHaveProperty('attempts')
  for (const view of [JSON.stringify(plan), JSON.stringify({ ...plan }), inspect(plan)]) {
    expect(view).not.toContain(credential)
    expect(view).not.toContain(reference)
    expect(view).not.toContain(envName)
  }
  for (const attempt of plan.attempts) {
    expect(Object.keys(attempt)).toEqual([])
    expect({ ...attempt }).not.toHaveProperty('apiKey')
    expect(JSON.stringify(attempt)).toBe('{}')
    expect(inspect(attempt)).not.toContain(credential)
  }
}

describe.each([
  { label: 'without a secret-store reader', withReader: false },
  { label: 'with an injected secret-store reader', withReader: true },
])('env credentials at the execution-plan boundary $label', ({ withReader }) => {
  async function buildPlan(environment: ProviderChannelSecretEnvironment) {
    const readSecret = vi.fn<ProviderChannelSecretStoreReader>(() => {
      throw new Error('env references must never reach the secret store')
    })
    try {
      return await buildProviderChannelExecutionPlan({
        environment,
        keyReferencesByChannelId: { 'env-channel-fixture': reference },
        model: 'openai/gpt-5',
        required: { json: false, stream: true, tools: false },
        ...(withReader ? { secretStoreReader: readSecret } : {}),
      })
    } finally {
      expect(readSecret).not.toHaveBeenCalled()
    }
  }

  it.each([
    { label: 'embedded CRLF', value: 'synthetic-private-key\r\nX-Fixture: injected' },
    { label: 'trailing CRLF', value: 'synthetic-private-key\r\n' },
    { label: '16,385 characters', value: 'k'.repeat(16_385) },
  ])('skips $label with invalid_value and zero attempts', async ({ value }) => {
    const plan = await buildPlan({ [envName]: value })

    expect.soft(plan.attempts).toHaveLength(0)
    expect(plan.diagnostics).toEqual([{
      channelId: 'env-channel-fixture',
      provider: 'openai',
      code: 'invalid_value',
      status: 'skipped',
    }])
    expectPrivate(plan, value)
  })

  it.each([
    { label: 'space-padded safe credential', value: '  synthetic-private-key  ', expected: 'synthetic-private-key' },
    { label: '16,384-character safe credential', value: 'k'.repeat(16_384), expected: 'k'.repeat(16_384) },
  ])('keeps a $label dispatchable and private', async ({ value, expected }) => {
    const plan = await buildPlan({ [envName]: value })

    expect(plan.attempts).toHaveLength(1)
    expect(plan.attempts[0]?.apiKey).toBe(expected)
    expect(plan.attempts[0]?.baseUrl).toBe('https://provider.example/v1')
    expect(plan.attempts[0]?.channelId).toBe('env-channel-fixture')
    expect(plan.attempts[0]?.provider).toBe('openai')
    expect(plan.diagnostics).toEqual([{
      channelId: 'env-channel-fixture',
      provider: 'openai',
      code: 'ready',
      status: 'ready',
    }])
    expectPrivate(plan, expected)
  })

  it('converts a throwing env accessor to a private skipped invalid_value diagnostic', async () => {
    const privateError = 'synthetic-private-accessor-error'
    const environment: ProviderChannelSecretEnvironment = {
      get [envName](): string {
        throw new Error(privateError)
      },
    }

    const plan = await buildPlan(environment)

    expect(plan.attempts).toHaveLength(0)
    expect(plan.diagnostics).toEqual([{
      channelId: 'env-channel-fixture',
      provider: 'openai',
      code: 'invalid_value',
      status: 'skipped',
    }])
    expectPrivate(plan, privateError)
  })
})
