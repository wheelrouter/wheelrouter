import { describe, expect, it } from 'vitest'
import { AUTO_ROUTER_MODEL, gatewayModels, type GatewayModel } from '#/lib/ai/models'

import {
  estimateChatRequestCostMicroUsd,
  estimateTokenCount,
  formatCostEstimateUsd,
} from '#/lib/chat/cost-estimate'

describe('chat cost estimate', () => {
  it('estimates token count at ~4 chars per token', () => {
    expect(estimateTokenCount('')).toBe(0)
    expect(estimateTokenCount('abcd')).toBe(1)
    expect(estimateTokenCount('abcde')).toBe(2)
  })

  it('formats micro USD as 4-decimal dollars', () => {
    expect(formatCostEstimateUsd(0)).toBe('$0.0000')
    expect(formatCostEstimateUsd(1_250_000)).toBe('$1.2500')
  })

  it('returns null for unknown models', () => {
    expect(
      estimateChatRequestCostMicroUsd({
        model: undefined,
        promptText: 'hello',
        maxTokens: 100,
      }),
    ).toBeNull()
  })

  it('estimates platform charges from the selected dynamic model pricing', () => {
    const model: GatewayModel = { ...gatewayModels[0], id: 'vendor/dynamic', pricing: { inputPerMillionUsd: 2, outputPerMillionUsd: 3 } }
    expect(estimateChatRequestCostMicroUsd({ model, promptText: 'abcdefgh', maxTokens: 100 })).toBe(304)
  })

  it('does not treat BYOK upstream pricing as a known platform balance charge', () => {
    const model: GatewayModel = { ...gatewayModels[0], id: 'vendor/byok', billingMode: 'external_byok', pricing: { inputPerMillionUsd: 2, outputPerMillionUsd: 3 } }
    expect(estimateChatRequestCostMicroUsd({ model, promptText: 'abcdefgh', maxTokens: 100 })).toBeNull()
  })

  it('does not advertise zero cost before Auto Router selects a concrete model', () => {
    expect(estimateChatRequestCostMicroUsd({ model: AUTO_ROUTER_MODEL, promptText: 'hello', maxTokens: 100 })).toBeNull()
  })
})
