import { describe, expect, it, vi } from 'vitest'

vi.mock('#/lib/provider-channel-routing.server', () => ({
  selectRuntimeProviderChannels: vi.fn(async () => [{
    id: 'channel-fixture', provider: 'openai', baseUrl: 'https://provider.example/v1',
  }]),
}))

import { buildProviderChannelExecutionPlan } from './provider-channel-execution-plan.server'

describe('secret cancellation at the execution-plan boundary', () => {
  it.each([false, true])('keeps the credential private with cancellation=%s', async cancelled => {
    const controller = new AbortController()
    let finish!: (value: string) => void
    const secret = new Promise<string>(resolve => { finish = resolve })
    let started!: () => void
    const reading = new Promise<void>(resolve => { started = resolve })
    const readSecret = vi.fn(() => { started(); return secret })

    const pending = buildProviderChannelExecutionPlan({
      environment: {},
      keyReferencesByChannelId: { 'channel-fixture': 'secret/provider/private-path' },
      model: 'openai/gpt-5',
      required: { json: false, stream: true, tools: false },
      secretStoreReader: readSecret,
      signal: controller.signal,
    })
    await reading
    finish('synthetic-private-credential')
    // The read reaction queues the race winner before this cancellation runs.
    if (cancelled) queueMicrotask(() => controller.abort())
    const plan = await pending

    expect(readSecret).toHaveBeenCalledOnce()
    expect(plan.attempts).toHaveLength(cancelled ? 0 : 1)
    expect(plan.diagnostics).toEqual([{
      channelId: 'channel-fixture', provider: 'openai',
      code: cancelled ? 'secret_store_unavailable' : 'ready',
      status: cancelled ? 'skipped' : 'ready',
    }])
    if (!cancelled) expect(plan.attempts[0]?.apiKey).toBe('synthetic-private-credential')
    expect(JSON.stringify(plan)).not.toContain('synthetic-private-credential')
    expect(JSON.stringify(plan)).not.toContain('private-path')
  })
})
