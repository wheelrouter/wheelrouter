import { estimateModelCostMicroUsd, type GatewayModel, type ProviderId } from '#/lib/ai/models'

type TokenPricing = Readonly<{
  inputPerMillionUsd: number
  outputPerMillionUsd: number
  longContext?: Readonly<NonNullable<GatewayModel['pricing']['longContext']>>
}>

export type UsagePriceVersion = Readonly<{
  // A caller-supplied identity, not proof of a persisted price registry.
  id: string
  modelId: string
  provider: ProviderId
  upstreamPricing: TokenPricing
  platformChargePricing: TokenPricing
}>

export type ProviderFundingSource =
  | Readonly<{ kind: 'platform'; provider: ProviderId }>
  | Readonly<{ kind: 'byok'; provider: ProviderId; credentialId: string }>

export type UsageBillingIdentity = Readonly<{
  gatewayRequestId: string
  generationId: string
  userId: string
  workspaceId: string | null
  apiKeyId: string | null
  surface: 'chat' | 'responses' | 'embeddings'
}>

export type UsageBillingTerms = Readonly<{
  identity: UsageBillingIdentity
  price: UsagePriceVersion
  fundingSource: ProviderFundingSource
  authorizedPlatformChargeMicroUsd: number
}>

export class PlatformChargeAuthorizationError extends Error {
  readonly code = 'platform_charge_authorization_exceeded'

  constructor() {
    super('Platform charge exceeds authorizedPlatformChargeMicroUsd.')
    this.name = 'PlatformChargeAuthorizationError'
  }
}

export function captureUsageBillingTerms(input: UsageBillingTerms): UsageBillingTerms {
  const identity = input.identity
  if (!identity || typeof identity !== 'object' || Array.isArray(identity)) {
    throw new Error('identity must be an object.')
  }
  requireNonEmpty(identity.gatewayRequestId, 'identity.gatewayRequestId')
  requireNonEmpty(identity.generationId, 'identity.generationId')
  requireNonEmpty(identity.userId, 'identity.userId')
  if (identity.workspaceId !== null) {
    requireNonEmpty(identity.workspaceId, 'identity.workspaceId')
  }
  if (identity.apiKeyId !== null) {
    requireNonEmpty(identity.apiKeyId, 'identity.apiKeyId')
  }
  if (identity.surface !== 'chat' && identity.surface !== 'responses' && identity.surface !== 'embeddings') {
    throw new Error('identity.surface must be chat, responses, or embeddings.')
  }
  requireNonNegativeInteger(input.authorizedPlatformChargeMicroUsd, 'authorizedPlatformChargeMicroUsd')
  requireNonEmpty(input.price.id, 'price.id')
  requireNonEmpty(input.price.modelId, 'price.modelId')
  if (input.fundingSource.kind !== 'platform' && input.fundingSource.kind !== 'byok') {
    throw new Error('fundingSource.kind must be platform or byok.')
  }
  if (input.price.provider !== input.fundingSource.provider) {
    throw new Error('fundingSource.provider must match price.provider.')
  }
  if (input.fundingSource.kind === 'byok') {
    requireNonEmpty(input.fundingSource.credentialId, 'fundingSource.credentialId')
  }
  return Object.freeze({
    identity: Object.freeze({
      gatewayRequestId: input.identity.gatewayRequestId,
      generationId: input.identity.generationId,
      userId: input.identity.userId,
      workspaceId: input.identity.workspaceId,
      apiKeyId: input.identity.apiKeyId,
      surface: input.identity.surface,
    }),
    price: Object.freeze({
      ...input.price,
      upstreamPricing: copyPricing(input.price.upstreamPricing),
      platformChargePricing: copyPricing(input.price.platformChargePricing),
    }),
    fundingSource: Object.freeze({ ...input.fundingSource }),
    authorizedPlatformChargeMicroUsd: input.authorizedPlatformChargeMicroUsd,
  })
}

export function calculateAuthorizedPlatformCharge(input: {
  billingTerms: UsageBillingTerms
  promptTokens?: number
  completionTokens?: number
}): number {
  requireNonNegativeInteger(input.promptTokens ?? 0, 'promptTokens')
  requireNonNegativeInteger(input.completionTokens ?? 0, 'completionTokens')
  // Terms may have been deserialized or directly constructed by a caller.
  const billingTerms = captureUsageBillingTerms(input.billingTerms)
  const price = billingTerms.price
  // The existing estimator only consumes pricing. This local descriptor is
  // never registered in a catalog and grants no inference capabilities.
  const pricingModel: GatewayModel = {
    id: price.modelId,
    name: price.modelId,
    ownedBy: price.provider,
    provider: price.provider,
    upstreamModel: price.modelId,
    categories: [],
    capabilities: { contextWindow: 0, input: [], output: [] },
    supportedParameters: [],
    pricing: price.platformChargePricing,
  }
  const amountMicroUsd = estimateModelCostMicroUsd({
    model: pricingModel,
    promptTokens: input.promptTokens,
    completionTokens: input.completionTokens,
  })
  if (amountMicroUsd > billingTerms.authorizedPlatformChargeMicroUsd) {
    throw new PlatformChargeAuthorizationError()
  }
  return amountMicroUsd
}

function requireNonNegativeInteger(value: number, field: string) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${field} must be a non-negative safe integer.`)
  }
}

function requireNonEmpty(value: string, field: string) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`${field} must be non-empty.`)
  }
}

function copyPricing(pricing: TokenPricing): TokenPricing {
  requireNonNegativeFinite(pricing.inputPerMillionUsd, 'inputPerMillionUsd')
  requireNonNegativeFinite(pricing.outputPerMillionUsd, 'outputPerMillionUsd')
  if (pricing.longContext) {
    requireNonNegativeInteger(pricing.longContext.promptTokenThreshold, 'promptTokenThreshold')
    requireNonNegativeFinite(pricing.longContext.inputMultiplier, 'inputMultiplier')
    requireNonNegativeFinite(pricing.longContext.outputMultiplier, 'outputMultiplier')
  }
  return Object.freeze({
    ...pricing,
    ...(pricing.longContext
      ? { longContext: Object.freeze({ ...pricing.longContext }) }
      : {}),
  })
}

function requireNonNegativeFinite(value: number, field: string) {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${field} must be finite and non-negative.`)
  }
}
