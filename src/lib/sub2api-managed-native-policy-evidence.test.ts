import { createHash } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import { gatewayModels } from './ai/models'
import type { ManagedCoreConfig } from './sub2api-managed-client.server'
import {
  assertManagedNativeModelPolicy,
  readManagedNativePolicyEvidence,
} from './sub2api-managed-native-policy-evidence'

const model = gatewayModels.find(candidate => candidate.id === 'openai/gpt-4.1-mini')!
const config: ManagedCoreConfig = {
  adminKey: 'unused', environment: 'test', groupId: 2,
  instanceId: 'sandbox-evidence', maxRequestCostMicroUsd: 1_000_000,
  origin: 'http://127.0.0.1:8091', secret: 'x'.repeat(32),
}
const now = new Date('2026-09-22T00:00:00.000Z')

function snapshot(patch: Record<string, unknown> = {}) {
  return JSON.stringify({
    schema: 'wheelrouter.managed-native-policy.v1',
    instance_id: config.instanceId,
    environment: config.environment,
    group_id: config.groupId,
    observed_at: '2026-09-21T23:00:00.000Z',
    expires_at: '2026-09-23T23:00:00.000Z',
    models: [{
      upstream_model: model.upstreamModel,
      input_per_million_usd: model.pricing.inputPerMillionUsd,
      output_per_million_usd: model.pricing.outputPerMillionUsd,
      long_context: null,
      context_window: model.capabilities.contextWindow,
      max_request_tokens: 100_000,
      max_request_cost_micro_usd: 25_000,
    }],
    ...patch,
  })
}

function environment(raw = snapshot()) {
  return {
    SUB2API_MANAGED_NATIVE_POLICY_EVIDENCE_ENABLED: 'true',
    SUB2API_MANAGED_NATIVE_POLICY_EVIDENCE_REF: 'ops/native-policy/2026-09-22',
    SUB2API_MANAGED_NATIVE_POLICY_SNAPSHOT_JSON: raw,
    SUB2API_MANAGED_NATIVE_POLICY_SNAPSHOT_SHA256: createHash('sha256').update(raw).digest('hex'),
  }
}

describe('managed native price and limit evidence', () => {
  it('is closed by default', () => {
    expect(() => readManagedNativePolicyEvidence(config, {}, now))
      .toThrow('managed_core_native_policy_evidence_disabled')
  })

  it('accepts a checksum-pinned, current, exact binding', () => {
    const evidence = readManagedNativePolicyEvidence(config, environment(), now)
    expect(evidence.models.size).toBe(1)
    expect(evidence.models.get(model.upstreamModel)?.maxRequestTokens).toBe(100_000)
    expect(assertManagedNativeModelPolicy({
      config, environment: environment(), estimatedCostMicroUsd: 10_000,
      estimatedTokens: 5_000, model, now,
    })).toMatchObject({ evidenceRef: 'ops/native-policy/2026-09-22' })
  })

  it('rejects digest, instance, environment and group mismatches', () => {
    expect(() => readManagedNativePolicyEvidence(config, {
      ...environment(), SUB2API_MANAGED_NATIVE_POLICY_SNAPSHOT_SHA256: '0'.repeat(64),
    }, now)).toThrow('evidence_invalid')
    for (const patch of [
      { instance_id: 'sandbox-other' },
      { environment: 'live' },
      { group_id: 3 },
    ]) {
      expect(() => readManagedNativePolicyEvidence(config, environment(snapshot(patch)), now))
        .toThrow('evidence_mismatch')
    }
  })

  it('rejects expired, future and overlong evidence windows', () => {
    for (const patch of [
      { expires_at: '2026-09-21T23:59:59.000Z' },
      { observed_at: '2026-09-22T00:02:00.000Z' },
      { observed_at: '2026-09-01T00:00:00.000Z' },
    ]) {
      expect(() => readManagedNativePolicyEvidence(config, environment(snapshot(patch)), now))
        .toThrow('evidence_expired')
    }
  })

  it('does not treat local catalog estimates as native price proof', () => {
    const rows = JSON.parse(snapshot()).models
    rows[0].input_per_million_usd += 0.01
    const raw = snapshot({ models: rows })
    expect(() => assertManagedNativeModelPolicy({
      config, environment: environment(raw), estimatedCostMicroUsd: 10_000,
      estimatedTokens: 5_000, model, now,
    })).toThrow('evidence_mismatch')
  })

  it('enforces native request token and cost limits independently', () => {
    for (const input of [
      { estimatedTokens: 100_001, estimatedCostMicroUsd: 1 },
      { estimatedTokens: 1, estimatedCostMicroUsd: 25_001 },
    ]) {
      expect(() => assertManagedNativeModelPolicy({
        config, environment: environment(), model, now, ...input,
      })).toThrow('native_policy_limit_exceeded')
    }
  })
})
