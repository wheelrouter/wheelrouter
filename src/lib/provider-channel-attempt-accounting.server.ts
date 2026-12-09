export const PROVIDER_CHANNEL_REJECTED_BEFORE_INFERENCE =
  'provider_rejected_before_inference' as const

export type ProviderChannelAttemptAccountingEvidence = Readonly<{
  channelId: string
  completionTokens: 0
  outcome: typeof PROVIDER_CHANNEL_REJECTED_BEFORE_INFERENCE
  promptTokens: 0
  providerRequestId?: string
  totalTokens: 0
  upstreamCostMicroUsd: 0
}>

const requiredEvidenceKeys = [
  'channelId',
  'completionTokens',
  'outcome',
  'promptTokens',
  'totalTokens',
  'upstreamCostMicroUsd',
] as const
const optionalEvidenceKey = 'providerRequestId' as const
const evidenceByResponse = new WeakMap<
  Response,
  ProviderChannelAttemptAccountingEvidence
>()

/**
 * Attaches non-serializable accounting evidence to the exact upstream
 * Response object. The sidecar intentionally has no header or body fallback.
 */
export function attachProviderChannelAttemptAccountingEvidence(
  response: Response,
  evidence: unknown,
): boolean {
  if (!(response instanceof Response) || evidenceByResponse.has(response)) {
    return false
  }

  const parsed = parseEvidence(evidence)
  if (!parsed) return false

  evidenceByResponse.set(response, parsed)
  return true
}

/**
 * Consumes evidence once and only when it belongs to the expected channel.
 * Deleting before comparison prevents identity-probing and replay.
 */
export function consumeProviderChannelAttemptAccountingEvidence(
  response: Response,
  expectedChannelId: string,
): ProviderChannelAttemptAccountingEvidence | null {
  if (!(response instanceof Response)) return null

  const evidence = evidenceByResponse.get(response)
  evidenceByResponse.delete(response)

  if (
    !evidence
    || !isValidChannelId(expectedChannelId)
    || evidence.channelId !== expectedChannelId
  ) {
    return null
  }

  return evidence
}

function parseEvidence(
  input: unknown,
): ProviderChannelAttemptAccountingEvidence | null {
  try {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) {
      return null
    }

    const keys = Reflect.ownKeys(input)
    const hasProviderRequestId = keys.includes(optionalEvidenceKey)
    const expectedKeyCount = requiredEvidenceKeys.length + (hasProviderRequestId ? 1 : 0)
    if (
      keys.length !== expectedKeyCount
      || keys.some((key) =>
        typeof key !== 'string'
        || (!requiredEvidenceKeys.includes(
          key as (typeof requiredEvidenceKeys)[number],
        ) && key !== optionalEvidenceKey),
      )
    ) {
      return null
    }

    const values = Object.create(null) as Record<string, unknown>
    for (const key of keys) {
      const descriptor = Object.getOwnPropertyDescriptor(input, key)
      if (!descriptor || !('value' in descriptor)) return null
      values[key as string] = descriptor.value
    }

    // Reflective Proxies can imitate data descriptors; cloning rejects them.
    structuredClone(input)

    if (
      !isValidChannelId(values.channelId)
      || values.outcome !== PROVIDER_CHANNEL_REJECTED_BEFORE_INFERENCE
      || !Object.is(values.promptTokens, 0)
      || !Object.is(values.completionTokens, 0)
      || !Object.is(values.totalTokens, 0)
      || !Object.is(values.upstreamCostMicroUsd, 0)
    ) {
      return null
    }

    let providerRequestId: string | undefined
    if (hasProviderRequestId) {
      const parsedProviderRequestId = readProviderRequestId(
        values.providerRequestId,
      )
      if (parsedProviderRequestId === null) return null
      providerRequestId = parsedProviderRequestId
    }

    const frozen = {
      channelId: values.channelId,
      completionTokens: 0 as const,
      outcome: PROVIDER_CHANNEL_REJECTED_BEFORE_INFERENCE,
      promptTokens: 0 as const,
      ...(providerRequestId === undefined ? {} : { providerRequestId }),
      totalTokens: 0 as const,
      upstreamCostMicroUsd: 0 as const,
    }
    return Object.freeze(frozen)
  } catch {
    return null
  }
}

function isValidChannelId(value: unknown): value is string {
  return typeof value === 'string'
    && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value)
}

function readProviderRequestId(value: unknown): string | null {
  if (
    typeof value !== 'string'
    || value.length < 1
    || value.length > 256
    || value.trim() !== value
    || /[^\x20-\x7E]/.test(value)
  ) {
    return null
  }
  return value
}
