import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import {
  createInvalidProviderChannelSecretStoreResult,
  inspectProviderChannelSecretStoreConfig,
  parseProviderChannelSecretStoreArguments,
  parseProviderChannelSecretStoreJsonc,
  serializeProviderChannelSecretStoreReadiness,
  shouldFailProviderChannelSecretStoreReadiness,
} from '../../scripts/check-provider-channel-secret-store-config'

const root = resolve(import.meta.dirname, '../..')
const script = join(root, 'scripts/check-provider-channel-secret-store-config.ts')
const tsx = join(root, 'node_modules/tsx/dist/cli.mjs')
const directories: string[] = []

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { force: true, recursive: true })
  }
})

describe('Provider Channel secret-store preflight CLI', () => {
  it('reports the current no-binding shape as safely disabled', () => {
    const result = run({})

    expect(result.status).toBe(0)
    expect(JSON.parse(result.stdout)).toEqual({
      configured_paths: 0,
      declared_bindings: 0,
      environment: 'default',
      missing_bindings: [],
      object: 'provider_channel_secret_store_readiness',
      status: 'disabled',
    })
  })

  it('accepts a complete top-level declaration and wrangler mapping', () => {
    const result = run({
      secrets_store_secrets: [{
        binding: 'OPENAI_PRIMARY_SECRET',
        secret_name: 'provider-openai-primary',
        store_id: 'store-id',
      }],
      vars: {
        PROVIDER_CHANNEL_SECRET_BINDINGS:
          '{"providers/openai/primary":"OPENAI_PRIMARY_SECRET"}',
      },
    })

    expect(result.status).toBe(0)
    expect(JSON.parse(result.stdout)).toMatchObject({
      configured_paths: 1,
      declared_bindings: 1,
      missing_bindings: [],
      status: 'ready',
    })
  })

  it('uses only a named environment and reports missing binding names safely', () => {
    const result = run({
      secrets_store_secrets: [{
        binding: 'IGNORED_TOP_LEVEL',
        secret_name: 'ignored',
        store_id: 'ignored',
      }],
      env: {
        staging: {
          secrets_store_secrets: [],
          vars: {
            PROVIDER_CHANNEL_SECRET_BINDINGS:
              '{"providers/openai/primary":"STAGING_SECRET"}',
          },
        },
      },
    }, ['--environment', 'staging', '--require-configured'])

    expect(result.status).toBe(1)
    const output = JSON.parse(result.stdout)
    expect(output).toMatchObject({
      configured_paths: 1,
      declared_bindings: 0,
      environment: 'staging',
      missing_bindings: ['STAGING_SECRET'],
      status: 'invalid',
    })
    expect(result.stdout).not.toContain('providers/openai/primary')
  })

  it('fails required mode when configuration is absent', () => {
    const result = run({}, ['--require-configured'])

    expect(result.status).toBe(1)
    expect(JSON.parse(result.stdout).status).toBe('disabled')
  })
})

describe('Provider Channel secret-store reusable inspection', () => {
  it('can be imported without running the CLI', () => {
    expect(process.exitCode).not.toBe(1)
  })

  it('inspects parsed configuration without reading files or process env', () => {
    const options = parseProviderChannelSecretStoreArguments([
      '--environment',
      'staging',
      '--require-configured',
    ])
    const result = inspectProviderChannelSecretStoreConfig({
      environmentBindingMap:
        '{"providers/openai/primary":"OPENAI_PRIMARY_SECRET"}',
      wranglerConfiguration: {
        env: {
          staging: {
            secrets_store_secrets: [{
              binding: 'OPENAI_PRIMARY_SECRET',
              secret_name: 'provider-openai-primary',
              store_id: 'store-id',
            }],
          },
        },
      },
    }, options)

    expect(result).toMatchObject({
      configured_paths: 1,
      declared_bindings: 1,
      environment: 'staging',
      missing_bindings: [],
      status: 'ready',
    })
    expect(shouldFailProviderChannelSecretStoreReadiness(result, options))
      .toBe(false)
  })

  it('exposes stable serialization and failure helpers', () => {
    const options = parseProviderChannelSecretStoreArguments([
      '--require-configured',
    ])
    const invalid = createInvalidProviderChannelSecretStoreResult('staging')

    expect(serializeProviderChannelSecretStoreReadiness(invalid)).toBe(
      `${JSON.stringify(invalid)}\n`,
    )
    expect(shouldFailProviderChannelSecretStoreReadiness(invalid, options))
      .toBe(true)
  })

  it('parses JSONC without changing comment-like string values', () => {
    expect(parseProviderChannelSecretStoreJsonc(`{
      // comment
      "vars": { "URL": "https://example.test/a//b", },
    }`)).toEqual({ vars: { URL: 'https://example.test/a//b' } })
  })

  it('fails closed without invoking hostile accessors', () => {
    let accessed = false
    const configuration = Object.create(null) as Record<string, unknown>
    Object.defineProperty(configuration, 'vars', {
      enumerable: true,
      get() {
        accessed = true
        return {}
      },
    })

    expect(() => inspectProviderChannelSecretStoreConfig({
      wranglerConfiguration: configuration,
    }, parseProviderChannelSecretStoreArguments([]))).toThrow()
    expect(accessed).toBe(false)
  })

  it('fails closed on non-plain configuration objects', () => {
    expect(() => inspectProviderChannelSecretStoreConfig({
      wranglerConfiguration: new (class HostileConfiguration {})(),
    }, parseProviderChannelSecretStoreArguments([]))).toThrow()
  })
})

function run(wrangler: object, args: string[] = []) {
  const directory = mkdtempSync(join(tmpdir(), 'provider-secret-preflight-'))
  directories.push(directory)
  writeFileSync(join(directory, 'wrangler.jsonc'), JSON.stringify(wrangler))
  const env = { ...process.env }
  delete env.PROVIDER_CHANNEL_SECRET_BINDINGS

  return spawnSync(
    process.execPath,
    [tsx, script, ...args],
    { cwd: directory, encoding: 'utf8', env },
  )
}
