import { describe, expect, it } from 'vitest'
import {
  readManagedAuthenticatedAcceptanceConfig,
  safeManagedAuthenticatedAcceptanceReadiness,
} from '../../scripts/managed-authenticated-acceptance-config'

function environment(): NodeJS.ProcessEnv {
  return {
    STRIPE_ACCEPTANCE_TEST_DATABASE_URL:
      'postgres://postgres:postgres@127.0.0.1:5432/agw_stripe_authenticated_test',
    MANAGED_AUTHENTICATED_ACCEPTANCE_BASE_URL: 'http://127.0.0.1:3107',
    MANAGED_AUTHENTICATED_ACCEPTANCE_SESSION_COOKIE:
      'better-auth.session_token=opaque-fixture-value',
    SUB2API_MANAGED_API_BASE_URL: 'http://127.0.0.1:8091/api/v1',
    SUB2API_MANAGED_ENABLED: 'true',
    SUB2API_MANAGED_ENVIRONMENT: 'test',
    SUB2API_MANAGED_INSTANCE_ID: 'sandbox-local',
    SUB2API_MANAGED_ADMIN_KEY: 'sandbox-admin-key',
    SUB2API_MANAGED_SECRET: 'sandbox-encryption-secret-at-least-32-characters',
    SUB2API_MANAGED_GROUP_ID: '42',
    SUB2API_MANAGED_SANDBOX: 'isolated',
  }
}

describe('managed authenticated acceptance config', () => {
  it('accepts only the isolated loopback test topology', () => {
    expect(readManagedAuthenticatedAcceptanceConfig(environment())).toEqual({
      appBaseUrl: 'http://127.0.0.1:3107',
      databaseUrl:
        'postgres://postgres:postgres@127.0.0.1:5432/agw_stripe_authenticated_test',
      sessionCookie: 'better-auth.session_token=opaque-fixture-value',
    })
  })

  it.each([
    'http://127.0.0.1:3000',
    'http://127.0.0.1:8088',
    'http://127.0.0.1:8091',
    'https://example.com',
  ])('rejects an unsafe app origin: %s', (baseUrl) => {
    expect(() =>
      readManagedAuthenticatedAcceptanceConfig({
        ...environment(),
        MANAGED_AUTHENTICATED_ACCEPTANCE_BASE_URL: baseUrl,
      }),
    ).toThrow(/explicit unused/)
  })

  it('rejects a non-sandbox managed destination', () => {
    expect(() =>
      readManagedAuthenticatedAcceptanceConfig({
        ...environment(),
        SUB2API_MANAGED_API_BASE_URL: 'https://provider.example/api/v1',
      }),
    ).toThrow(/isolated test managed core/)
  })

  it('rejects incomplete managed credentials without serializing them', () => {
    const env: NodeJS.ProcessEnv = {
      ...environment(),
      SUB2API_MANAGED_ADMIN_KEY: '',
    }
    const output = JSON.stringify(
      safeManagedAuthenticatedAcceptanceReadiness(env),
    )
    expect(output).toContain('sandbox admin key')
    expect(output).not.toContain(env.SUB2API_MANAGED_SECRET)
  })

  it('never includes the session cookie in readiness output', () => {
    const env = environment()
    const output = JSON.stringify(
      safeManagedAuthenticatedAcceptanceReadiness(env),
    )
    expect(output).not.toContain(
      env.MANAGED_AUTHENTICATED_ACCEPTANCE_SESSION_COOKIE,
    )
    expect(output).not.toContain('opaque-fixture-value')
  })
})
