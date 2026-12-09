import { describe, expect, it } from 'vitest'
import { gatewayModels } from './ai/models'
import { validateManagedCoreInferencePolicy } from './sub2api-managed-inference-policy'

const textModel = gatewayModels.find(model => model.id === 'openai/gpt-4.1-mini')!
const config = {
  adminKey: 'unused', environment: 'test' as const, groupId: 1,
  instanceId: 'sandbox-policy', maxRequestCostMicroUsd: 25_000,
  origin: 'http://127.0.0.1:8091', secret: 'x'.repeat(32),
}
const base = { body: { messages: [{ role: 'user', content: 'hello' }] }, config,
  estimatedCostMicroUsd: 10_000, estimatedTokens: 100, model: textModel }

describe('managed core inference policy', () => {
  it('accepts a bounded text request', () => {
    expect(validateManagedCoreInferencePolicy(base)).toBeNull()
  })

  it('rejects cost and context bounds before dispatch', async () => {
    const costly = validateManagedCoreInferencePolicy({ ...base, estimatedCostMicroUsd: 25_001 })!
    expect(costly.status).toBe(403)
    expect((await costly.json()).error.code).toBe('managed_core_request_cost_limit')
    const oversized = validateManagedCoreInferencePolicy({
      ...base, estimatedTokens: textModel.capabilities.contextWindow + 1,
    })!
    expect(oversized.status).toBe(400)
    expect((await oversized.json()).error.code).toBe('managed_core_context_window_exceeded')
  })

  it('rejects request modalities the selected model cannot support', async () => {
    const textOnlyModel = { ...textModel, capabilities: { ...textModel.capabilities, input: ['text' as const] } }
    const image = validateManagedCoreInferencePolicy({ ...base, model: textOnlyModel,
      body: { messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: 'https://example.test/a.png' } }] }] } })!
    expect((await image.json()).error.code).toBe('managed_core_input_modality_not_allowed')
    const output = validateManagedCoreInferencePolicy({ ...base, body: { ...base.body, modalities: ['audio'] } })!
    expect((await output.json()).error.code).toBe('managed_core_output_modality_not_allowed')
  })
})
