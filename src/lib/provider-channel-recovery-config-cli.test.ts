import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import {
  inspectProviderChannelRecoveryReadiness,
  parseProviderChannelRecoveryReadinessArgs,
  serializeProviderChannelRecoveryReadiness,
  shouldFailProviderChannelRecoveryReadiness,
} from '../../scripts/check-provider-channel-recovery-config'

const secret = 'recovery-cli-secret-that-must-never-be-printed'
const script = fileURLToPath(new URL(
  '../../scripts/check-provider-channel-recovery-config.ts',
  import.meta.url,
))

function cleanEnvironment(overrides: NodeJS.ProcessEnv = {}) {
  const environment = { ...process.env, ...overrides }
  for (const name of Object.keys(environment)) {
    if (name.startsWith('PROVIDER_CHANNEL_RECOVERY_')) delete environment[name]
  }
  return { ...environment, ...overrides }
}

describe('provider channel recovery readiness', () => {
  it('distinguishes an optional disabled scheduler without exposing environment values', () => {
    const result = inspectProviderChannelRecoveryReadiness({}, {})
    expect(result).toEqual({
      status: 'disabled',
      ready: false,
      requireConfigured: false,
      blocker: null,
    })
    expect(shouldFailProviderChannelRecoveryReadiness(result)).toBe(false)
    expect(serializeProviderChannelRecoveryReadiness(result)).toMatchObject({
      status: 'disabled',
      ready: false,
      secret_configured: false,
      settings: null,
      database_connections: 0,
      network_requests: 0,
    })
  })

  it('fails a disabled scheduler only when configuration is required', () => {
    const result = inspectProviderChannelRecoveryReadiness({}, {
      requireConfigured: true,
    })
    expect(result).toMatchObject({
      status: 'disabled',
      blocker: 'not_configured',
    })
    expect(shouldFailProviderChannelRecoveryReadiness(result)).toBe(true)
  })

  it('reports only normalized safe settings for a ready scheduler', () => {
    const environment = {
      PROVIDER_CHANNEL_RECOVERY_ENABLED: ' true ',
      PROVIDER_CHANNEL_RECOVERY_SECRET: ` ${secret} `,
      PROVIDER_CHANNEL_RECOVERY_BATCH_LIMIT: '12',
      PROVIDER_CHANNEL_RECOVERY_CONCURRENCY: '4',
      PROVIDER_CHANNEL_RECOVERY_TIMEOUT_MS: '9000',
    }
    const output = serializeProviderChannelRecoveryReadiness(
      inspectProviderChannelRecoveryReadiness(environment, {
        requireConfigured: true,
      }),
    )
    expect(output).toMatchObject({
      status: 'ready',
      ready: true,
      require_configured: true,
      secret_configured: true,
      settings: { batch_limit: 12, concurrency: 4, timeout_ms: 9_000 },
      database_connections: 0,
      network_requests: 0,
    })
    expect(JSON.stringify(output)).not.toContain(secret)
  })

  it('maps invalid configuration to a fixed blocker without reflecting raw values', () => {
    const rawValue = 'private-invalid-secret-value'
    const output = serializeProviderChannelRecoveryReadiness(
      inspectProviderChannelRecoveryReadiness({
        PROVIDER_CHANNEL_RECOVERY_ENABLED: 'true',
        PROVIDER_CHANNEL_RECOVERY_SECRET: rawValue,
      }),
    )
    expect(output).toMatchObject({
      status: 'invalid',
      ready: false,
      blocker: 'invalid_configuration',
      secret_configured: false,
      settings: null,
    })
    expect(JSON.stringify(output)).not.toContain(rawValue)
  })

  it('accepts only the documented flag', () => {
    expect(parseProviderChannelRecoveryReadinessArgs([])).toEqual({
      requireConfigured: false,
    })
    expect(parseProviderChannelRecoveryReadinessArgs(['--require-configured']))
      .toEqual({ requireConfigured: true })
    expect(parseProviderChannelRecoveryReadinessArgs(['--unknown'])).toBeNull()
  })
})

describe('provider channel recovery readiness CLI', () => {
  it('prints safe disabled JSON and exits successfully by default', () => {
    const stdout = execFileSync('npx', ['tsx', script], {
      encoding: 'utf8',
      env: cleanEnvironment(),
    })
    expect(JSON.parse(stdout)).toMatchObject({ status: 'disabled', ready: false })
  })

  it('prints safe enabled JSON without the scheduler secret', () => {
    const stdout = execFileSync('npx', ['tsx', script, '--require-configured'], {
      encoding: 'utf8',
      env: cleanEnvironment({
        PROVIDER_CHANNEL_RECOVERY_ENABLED: 'true',
        PROVIDER_CHANNEL_RECOVERY_SECRET: secret,
      }),
    })
    expect(JSON.parse(stdout)).toMatchObject({
      status: 'ready',
      ready: true,
      secret_configured: true,
      settings: { batch_limit: 64, concurrency: 3, timeout_ms: 5_000 },
      database_connections: 0,
      network_requests: 0,
    })
    expect(stdout).not.toContain(secret)
  })

  it('exits unsuccessfully with a fixed blocker when required but disabled', () => {
    const result = spawnSync('npx', ['tsx', script, '--require-configured'], {
      encoding: 'utf8',
      env: cleanEnvironment(),
    })
    expect(result.status).toBe(1)
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: 'disabled',
      blocker: 'not_configured',
    })
    expect(result.stderr).toBe('')
  })
})
