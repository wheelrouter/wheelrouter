import { createHash } from 'node:crypto'

import type { GatewayModel } from './ai/models'
import type { ManagedCoreConfig } from './sub2api-managed-client.server'

type Environment = Readonly<Record<string, string | undefined>>

const SHA256 = /^[a-f0-9]{64}$/
const EVIDENCE_REF = /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{7,199}$/
const PLACEHOLDER = /(replace-with|change-?me|placeholder|example|todo|pending)/i
const MAX_SNAPSHOT_BYTES = 256 * 1024
const MAX_MODELS = 1_000
const MAX_VALIDITY_MS = 7 * 24 * 60 * 60 * 1_000

export type ManagedNativeModelPolicyEvidence = {
  upstreamModel: string
  inputPerMillionUsd: number
  outputPerMillionUsd: number
  longContext: NonNullable<GatewayModel['pricing']['longContext']> | null
  contextWindow: number
  maxRequestTokens: number
  maxRequestCostMicroUsd: number
}

export type ManagedNativePolicyEvidence = {
  evidenceRef: string
  observedAt: Date
  expiresAt: Date
  models: ReadonlyMap<string, ManagedNativeModelPolicyEvidence>
}

/**
 * Reads a short-lived operator export that is checksum-pinned in deployment
 * configuration. This is separate from WheelRouter's public catalog: the
 * catalog may help estimate cost, but it is never native price evidence.
 */
export function readManagedNativePolicyEvidence(
  config: ManagedCoreConfig,
  environment: Environment = process.env,
  now = new Date(),
): ManagedNativePolicyEvidence {
  if (readBoolean(environment.SUB2API_MANAGED_NATIVE_POLICY_EVIDENCE_ENABLED) !== true) {
    throw new Error('managed_core_native_policy_evidence_disabled')
  }
  const raw = environment.SUB2API_MANAGED_NATIVE_POLICY_SNAPSHOT_JSON ?? ''
  if (!raw || Buffer.byteLength(raw, 'utf8') > MAX_SNAPSHOT_BYTES) {
    throw new Error('managed_core_native_policy_evidence_invalid')
  }
  const expectedDigest = environment.SUB2API_MANAGED_NATIVE_POLICY_SNAPSHOT_SHA256?.trim().toLowerCase() ?? ''
  const actualDigest = createHash('sha256').update(raw, 'utf8').digest('hex')
  if (!SHA256.test(expectedDigest) || expectedDigest !== actualDigest) {
    throw new Error('managed_core_native_policy_evidence_invalid')
  }
  const evidenceRef = environment.SUB2API_MANAGED_NATIVE_POLICY_EVIDENCE_REF?.trim() ?? ''
  if (!EVIDENCE_REF.test(evidenceRef) || PLACEHOLDER.test(evidenceRef) || /[\r\n]/.test(evidenceRef)) {
    throw new Error('managed_core_native_policy_evidence_invalid')
  }

  let value: unknown
  try { value = JSON.parse(raw) }
  catch { throw new Error('managed_core_native_policy_evidence_invalid') }
  const record = asRecord(value)
  if (record.schema !== 'wheelrouter.managed-native-policy.v1' ||
      record.instance_id !== config.instanceId || record.environment !== config.environment ||
      record.group_id !== config.groupId || !Array.isArray(record.models) ||
      record.models.length < 1 || record.models.length > MAX_MODELS) {
    throw new Error('managed_core_native_policy_evidence_mismatch')
  }
  const observedAt = parseDate(record.observed_at)
  const expiresAt = parseDate(record.expires_at)
  const nowMs = now.getTime()
  if (!Number.isFinite(nowMs) || observedAt.getTime() > nowMs + 60_000 ||
      expiresAt.getTime() <= nowMs || expiresAt.getTime() <= observedAt.getTime() ||
      expiresAt.getTime() - observedAt.getTime() > MAX_VALIDITY_MS) {
    throw new Error('managed_core_native_policy_evidence_expired')
  }

  const models = new Map<string, ManagedNativeModelPolicyEvidence>()
  for (const item of record.models) {
    const parsed = parseModel(item)
    if (models.has(parsed.upstreamModel)) throw new Error('managed_core_native_policy_evidence_invalid')
    models.set(parsed.upstreamModel, parsed)
  }
  return { evidenceRef, observedAt, expiresAt, models }
}

export function assertManagedNativeModelPolicy(input: {
  config: ManagedCoreConfig
  environment?: Environment
  estimatedCostMicroUsd: number
  estimatedTokens: number
  model: GatewayModel
  now?: Date
}) {
  const evidence = readManagedNativePolicyEvidence(
    input.config,
    input.environment ?? process.env,
    input.now ?? new Date(),
  )
  const native = evidence.models.get(input.model.upstreamModel)
  if (!native || native.contextWindow !== input.model.capabilities.contextWindow ||
      native.inputPerMillionUsd !== input.model.pricing.inputPerMillionUsd ||
      native.outputPerMillionUsd !== input.model.pricing.outputPerMillionUsd ||
      !sameLongContext(native.longContext, input.model.pricing.longContext ?? null)) {
    throw new Error('managed_core_native_policy_evidence_mismatch')
  }
  if (!Number.isSafeInteger(input.estimatedTokens) || input.estimatedTokens < 1 ||
      input.estimatedTokens > native.maxRequestTokens ||
      !Number.isSafeInteger(input.estimatedCostMicroUsd) || input.estimatedCostMicroUsd < 0 ||
      input.estimatedCostMicroUsd > native.maxRequestCostMicroUsd) {
    throw new Error('managed_core_native_policy_limit_exceeded')
  }
  return { evidenceRef: evidence.evidenceRef, expiresAt: evidence.expiresAt }
}

function parseModel(value: unknown): ManagedNativeModelPolicyEvidence {
  const row = asRecord(value)
  const upstreamModel = typeof row.upstream_model === 'string' ? row.upstream_model.trim() : ''
  const inputPerMillionUsd = finiteNonNegative(row.input_per_million_usd)
  const outputPerMillionUsd = finiteNonNegative(row.output_per_million_usd)
  const contextWindow = positiveInteger(row.context_window)
  const maxRequestTokens = positiveInteger(row.max_request_tokens)
  const maxRequestCostMicroUsd = positiveInteger(row.max_request_cost_micro_usd)
  if (!upstreamModel || upstreamModel.length > 200 || /[\r\n]/.test(upstreamModel) ||
      maxRequestTokens > contextWindow || maxRequestCostMicroUsd > 1_000_000_000) {
    throw new Error('managed_core_native_policy_evidence_invalid')
  }
  let longContext: NonNullable<GatewayModel['pricing']['longContext']> | null = null
  if (row.long_context !== null && row.long_context !== undefined) {
    const long = asRecord(row.long_context)
    const inputMultiplier = finitePositive(long.input_multiplier)
    const outputMultiplier = finitePositive(long.output_multiplier)
    const promptTokenThreshold = positiveInteger(long.prompt_token_threshold)
    if (promptTokenThreshold >= contextWindow) throw new Error('managed_core_native_policy_evidence_invalid')
    longContext = { inputMultiplier, outputMultiplier, promptTokenThreshold }
  }
  return { upstreamModel, inputPerMillionUsd, outputPerMillionUsd, longContext,
    contextWindow, maxRequestTokens, maxRequestCostMicroUsd }
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('managed_core_native_policy_evidence_invalid')
  }
  return value as Record<string, unknown>
}

function parseDate(value: unknown) {
  if (typeof value !== 'string') throw new Error('managed_core_native_policy_evidence_invalid')
  const date = new Date(value)
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== value) {
    throw new Error('managed_core_native_policy_evidence_invalid')
  }
  return date
}

function positiveInteger(value: unknown) {
  if (!Number.isSafeInteger(value) || (value as number) < 1) {
    throw new Error('managed_core_native_policy_evidence_invalid')
  }
  return value as number
}

function finiteNonNegative(value: unknown) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error('managed_core_native_policy_evidence_invalid')
  }
  return value
}

function finitePositive(value: unknown) {
  const result = finiteNonNegative(value)
  if (result === 0) throw new Error('managed_core_native_policy_evidence_invalid')
  return result
}

function sameLongContext(
  left: NonNullable<GatewayModel['pricing']['longContext']> | null,
  right: NonNullable<GatewayModel['pricing']['longContext']> | null,
) {
  return left === null ? right === null : right !== null &&
    left.inputMultiplier === right.inputMultiplier &&
    left.outputMultiplier === right.outputMultiplier &&
    left.promptTokenThreshold === right.promptTokenThreshold
}

function readBoolean(value: string | undefined) {
  const normalized = value?.trim().toLowerCase()
  if (!normalized || normalized === 'false') return false
  if (normalized === 'true') return true
  throw new Error('managed_core_native_policy_evidence_invalid')
}
