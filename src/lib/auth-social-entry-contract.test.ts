import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import {
  AUTH_SOCIAL_ENTRY_ASSERTION_NAMES,
  checkAuthSocialEntryContract,
  loadAuthSocialEntrySources,
  serializeAuthSocialEntryContract,
  type AuthSocialEntrySources,
} from '../../scripts/check-auth-social-entry-contract'

const sources = loadAuthSocialEntrySources()

function replaceSource<K extends keyof AuthSocialEntrySources>(
  name: K,
  search: string,
  replacement: string,
) {
  expect(sources[name]).toContain(search)
  return {
    ...sources,
    [name]: sources[name].replace(search, replacement),
  }
}

describe('auth social entry static contract checker', () => {
  it('passes the repository contract with fixed assertion names and no network', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const result = checkAuthSocialEntryContract(sources)

    expect(result).toMatchObject({
      checksFailed: 0,
      checksPassed: AUTH_SOCIAL_ENTRY_ASSERTION_NAMES.length,
      checksTotal: AUTH_SOCIAL_ENTRY_ASSERTION_NAMES.length,
      passed: true,
    })
    expect(result.assertions.map((assertion) => assertion.name)).toEqual(
      AUTH_SOCIAL_ENTRY_ASSERTION_NAMES,
    )
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it.each([
    {
      assertion: 'sign_in_route_exposes_social_entries',
      name: 'login route',
      sources: replaceSource('login', 'initialView="signIn"', 'initialView="signUp"'),
    },
    {
      assertion: 'register_route_exposes_social_entries',
      name: 'register route',
      sources: replaceSource('register', 'initialView="signUp"', 'initialView="signIn"'),
    },
    {
      assertion: 'github_and_google_entries_are_always_rendered',
      name: 'provider entries',
      sources: replaceSource('dialog', "['github', 'google']", "['google']"),
    },
    {
      assertion: 'enabled_provider_entries_are_not_visibility_gated',
      name: 'provider visibility wrapper',
      sources: replaceSource(
        'dialog',
        "{(['github', 'google'] as const).map(provider => {",
        "{configuredProviders.length > 0 && (['github', 'google'] as const).map(provider => {",
      ),
    },
    {
      assertion: 'unconfigured_entries_are_disabled_and_accessibly_labeled',
      name: 'disabled unavailable state',
      sources: replaceSource('dialog', 'disabled={!enabled || pending}', 'disabled={pending}'),
    },
    {
      assertion: 'configured_entries_use_better_auth_with_activity_callback',
      name: 'Better Auth callback',
      sources: replaceSource('dialog', "callbackURL: new URL('/dashboard#workspace-activity', window.location.origin).href", "callbackURL: '/dashboard'"),
    },
    {
      assertion: 'frontend_provider_configuration_supports_github_and_google',
      name: 'frontend provider allowlist',
      sources: replaceSource(
        'socialProviders',
        "['google', 'github', 'wechat', 'slack']",
        "['google', 'wechat', 'slack']",
      ),
    },
    {
      assertion: 'github_backend_registration_requires_both_credentials',
      name: 'GitHub credential guard',
      sources: replaceSource(
        'githubAuth',
        'if (!clientId || !clientSecret) return null',
        'if (!clientId) return null',
      ),
    },
    {
      assertion: 'google_backend_registration_requires_both_credentials',
      name: 'Google credential guard',
      sources: replaceSource(
        'auth',
        'process.env[`${provider}_CLIENT_SECRET`]',
        'true',
      ),
    },
    {
      assertion: 'development_env_example_documents_social_configuration',
      name: 'development env example',
      sources: replaceSource('envDevelopment', 'GITHUB_CLIENT_SECRET=""', ''),
    },
    {
      assertion: 'production_env_example_documents_social_configuration',
      name: 'production env example',
      sources: replaceSource('envProduction', 'GOOGLE_CLIENT_ID=""', ''),
    },
  ] as const)('fails the fixed $name assertion when its contract regresses', ({ assertion, sources }) => {
    const result = checkAuthSocialEntryContract(sources)
    expect(result.assertions.find((item) => item.name === assertion)).toMatchObject({
      name: assertion,
      passed: false,
    })
  })

  it('rejects a configured-provider filter that removes disabled provider entries', () => {
    const filteredSources = replaceSource(
      'dialog',
      "(['github', 'google'] as const).map(provider => {",
      "(['github', 'google'] as const).filter(provider => configuredProviders.includes(provider)).map(provider => {",
    )

    const result = checkAuthSocialEntryContract(filteredSources)
    expect(result.assertions.find(
      (item) => item.name === 'enabled_provider_entries_are_not_visibility_gated',
    )).toMatchObject({ passed: false })
  })

  it('rejects an early return that silently omits an unconfigured provider', () => {
    const gatedSources = replaceSource(
      'dialog',
      'const Icon = providerIcons[provider]',
      'if (!configuredProviders.includes(provider)) return null\n            const Icon = providerIcons[provider]',
    )

    const result = checkAuthSocialEntryContract(gatedSources)
    expect(result.assertions.find(
      (item) => item.name === 'enabled_provider_entries_are_not_visibility_gated',
    )).toMatchObject({
      failures: expect.arrayContaining([
        'provider entry callback must have one unconditional button return',
      ]),
      passed: false,
    })
  })

  it('serializes deterministic, offline, read-only JSON evidence', () => {
    const serialized = serializeAuthSocialEntryContract(
      checkAuthSocialEntryContract(sources),
    )
    expect(serialized).toMatchObject({
      checks_failed: 0,
      checks_passed: AUTH_SOCIAL_ENTRY_ASSERTION_NAMES.length,
      checks_total: AUTH_SOCIAL_ENTRY_ASSERTION_NAMES.length,
      filesystem_mode: 'read_only',
      mode: 'offline',
      network_operations: 0,
      object: 'auth_social_entry_contract',
      passed: true,
    })
    expect(serialized).not.toHaveProperty('checked_at')
  })

  it('runs directly with one JSON document', () => {
    const output = execFileSync(
      process.execPath,
      [
        resolve('node_modules/tsx/dist/cli.mjs'),
        resolve('scripts/check-auth-social-entry-contract.ts'),
        '--json',
      ],
      { encoding: 'utf8' },
    )
    const lines = output.trim().split('\n')
    expect(lines).toHaveLength(1)
    expect(JSON.parse(lines[0] ?? '{}')).toMatchObject({
      checks_failed: 0,
      checks_total: AUTH_SOCIAL_ENTRY_ASSERTION_NAMES.length,
      filesystem_mode: 'read_only',
      mode: 'offline',
      network_operations: 0,
      object: 'auth_social_entry_contract',
      passed: true,
    })
  })
})
