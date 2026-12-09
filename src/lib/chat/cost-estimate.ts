import { estimateModelCostMicroUsd, type GatewayModel } from '#/lib/ai/models'

// A text-only estimate, not a reservation or authorization. Final usage is authoritative.
export function estimateTokenCount(text: string): number {
  if (!text) return 0
  return Math.ceil(text.length / 4)
}

export function estimateChatRequestCostMicroUsd(input: {
  model: GatewayModel | undefined
  promptText: string
  maxTokens: number
}): number | null {
  const { model } = input
  // BYOK prices describe upstream spend, not platform charges. Virtual routers
  // have no concrete price until routing; neither case establishes a zero fee.
  if (!model || model.billingMode === 'external_byok' || model.provider === 'gateway') return null
  return estimateModelCostMicroUsd({
    model,
    promptTokens: estimateTokenCount(input.promptText),
    completionTokens: input.maxTokens,
  })
}

export function formatCostEstimateUsd(microUsd: number): string {
  return `$${(microUsd / 1_000_000).toFixed(4)}`
}
