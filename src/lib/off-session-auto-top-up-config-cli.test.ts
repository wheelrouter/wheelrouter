import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import {
  inspectOffSessionAutoTopUpReadiness,
  parseOffSessionAutoTopUpReadinessArgs,
  runOffSessionAutoTopUpReadiness,
  serializeOffSessionAutoTopUpReadiness,
  shouldFailOffSessionAutoTopUpReadiness,
} from '../../scripts/check-off-session-auto-top-up-config'

const script = fileURLToPath(new URL(
  '../../scripts/check-off-session-auto-top-up-config.ts',
  import.meta.url,
))
const acceptanceRef = 'stripe:acceptance:test:saved-card-off-session:v1:sentinelprivateacceptancereference'
const stripeKey = 'sk_test_sentinel_private_stripe_key'
const rawInvalidValue = 'sentinel-private-invalid-value'

function cleanEnvironment(overrides: NodeJS.ProcessEnv = {}) {
  const environment = { ...process.env }
  for (const name of Object.keys(environment)) {
    if (
      name.startsWith('OFF_SESSION_AUTO_TOP_UP_')
      || name.startsWith('MANAGED_NATIVE_CHECKOUT_')
      || name.startsWith('SUB2API_')
      || name === 'BILLING_ENVIRONMENT'
      || name === 'STRIPE_SECRET_KEY'
    ) {
      delete environment[name]
    }
  }
  return { ...environment, ...overrides }
}

describe('off-session auto-top-up readiness', () => {
  it('is importable and treats disabled configuration as optional by default', () => {
    const result = inspectOffSessionAutoTopUpReadiness({})

    expect(result).toEqual({
      status: 'disabled',
      ready: false,
      enabled: false,
      requireEnabled: false,
      acceptanceRecorded: false,
      managedNativeCheckoutConsistent: false,
      blocker: null,
    })
    expect(shouldFailOffSessionAutoTopUpReadiness(result)).toBe(false)
  })

  it('supports strict and require-enabled aliases', () => {
    expect(parseOffSessionAutoTopUpReadinessArgs([])).toEqual({
      requireEnabled: false,
    })
    expect(parseOffSessionAutoTopUpReadinessArgs(['--strict'])).toEqual({
      requireEnabled: true,
    })
    expect(parseOffSessionAutoTopUpReadinessArgs(['--require-enabled']))
      .toEqual({ requireEnabled: true })
    expect(parseOffSessionAutoTopUpReadinessArgs(['--unknown'])).toBeNull()

    const result = runOffSessionAutoTopUpReadiness(['--strict'], {})
    expect(result.exitCode).toBe(1)
    expect(result.output).toMatchObject({
      status: 'disabled',
      blocker: 'not_enabled',
      require_enabled: true,
    })
  })

  it('reports enabled readiness without exposing acceptance or Stripe values', () => {
    const environment = {
      BILLING_ENVIRONMENT: 'test',
      OFF_SESSION_AUTO_TOP_UP_ENABLED: 'true',
      OFF_SESSION_AUTO_TOP_UP_ENVIRONMENT: 'test',
      OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF: acceptanceRef,
      STRIPE_SECRET_KEY: stripeKey,
    }
    const output = serializeOffSessionAutoTopUpReadiness(
      inspectOffSessionAutoTopUpReadiness(environment, {
        requireEnabled: true,
      }),
    )
    const serialized = JSON.stringify(output)

    expect(output).toEqual({
      object: 'off_session_auto_top_up_readiness',
      status: 'ready',
      ready: true,
      enabled: true,
      require_enabled: true,
      acceptance_recorded: true,
      managed_native_checkout_consistent: false,
      blocker: null,
      database_operations: false,
      network_operations: false,
      stripe_operations: false,
    })
    expect(serialized).not.toContain(acceptanceRef)
    expect(serialized).not.toContain(stripeKey)
  })

  it('maps configuration failures to one fixed blocker without reflection', () => {
    const output = runOffSessionAutoTopUpReadiness([], {
      BILLING_ENVIRONMENT: rawInvalidValue,
      OFF_SESSION_AUTO_TOP_UP_ENABLED: rawInvalidValue,
      OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF: acceptanceRef,
      STRIPE_SECRET_KEY: stripeKey,
    }).output
    const serialized = JSON.stringify(output)

    expect(output).toMatchObject({
      status: 'invalid',
      ready: false,
      enabled: false,
      blocker: 'invalid_configuration',
    })
    expect(serialized).not.toContain(rawInvalidValue)
    expect(serialized).not.toContain(acceptanceRef)
    expect(serialized).not.toContain(stripeKey)
  })

  it('maps invalid arguments to a fixed blocker', () => {
    expect(runOffSessionAutoTopUpReadiness(['--unknown'], {})).toMatchObject({
      exitCode: 1,
      output: {
        status: 'invalid',
        blocker: 'invalid_arguments',
      },
    })
  })
})

describe('off-session auto-top-up readiness CLI', () => {
  it('prints safe disabled JSON and exits successfully by default', () => {
    const result = runCli([])

    expect(result.status).toBe(0)
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: 'disabled',
      ready: false,
      blocker: null,
    })
    expect(result.stderr).toBe('')
  })

  it('fails safely when disabled configuration is required', () => {
    const result = runCli(['--require-enabled'])

    expect(result.status).toBe(1)
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: 'disabled',
      ready: false,
      blocker: 'not_enabled',
    })
    expect(result.stderr).toBe('')
  })

  it('prints only safe fixed output for invalid configuration', () => {
    const result = runCli([], {
      BILLING_ENVIRONMENT: rawInvalidValue,
      OFF_SESSION_AUTO_TOP_UP_ENABLED: 'true',
      OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF: acceptanceRef,
      STRIPE_SECRET_KEY: stripeKey,
    })
    const combinedOutput = `${result.stdout}${result.stderr}`

    expect(result.status).toBe(1)
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: 'invalid',
      blocker: 'invalid_configuration',
    })
    expect(combinedOutput).not.toContain(rawInvalidValue)
    expect(combinedOutput).not.toContain(acceptanceRef)
    expect(combinedOutput).not.toContain(stripeKey)
    expect(result.stderr).toBe('')
  })
})

function runCli(args: string[], overrides: NodeJS.ProcessEnv = {}) {
  return spawnSync('npx', ['tsx', script, ...args], {
    cwd: fileURLToPath(new URL('../..', import.meta.url)),
    encoding: 'utf8',
    env: cleanEnvironment(overrides),
  })
}
