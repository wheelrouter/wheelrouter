import { spawnSync } from 'node:child_process'
import {
  linkSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import { MANAGED_ACCEPTANCE_OBJECTS } from './managed-acceptance-artifact'

const directories: string[] = []
const script = 'scripts/build-managed-acceptance-evidence.ts'

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { force: true, recursive: true })
  }
})

function rawArtifact(
  type: 'sandbox' | 'authenticated' | 'image',
  includeImageAssertions = false,
) {
  const assertions = type === 'sandbox'
    ? [
        'managed_identity_is_created_or_reused_once',
        'native_test_credit_is_replay_safe',
        'synthetic_text_receipt_reconciles_exact_cost',
        'disabled_frontend_key_is_rejected',
        ...(includeImageAssertions
          ? [
              'image_request_uses_account_scoped_native_key',
              'image_receipt_reconciles_exact_cost',
              'image_idempotency_replay_is_rejected',
              'image_replay_creates_no_second_debit',
            ]
          : []),
      ]
    : type === 'authenticated'
      ? [
          'better_auth_session_is_valid',
          'session_user_belongs_to_isolated_database',
          'session_catalog_is_account_scoped_and_managed',
          'native_identity_is_created_or_reused_once',
          'native_test_balance_is_pre_funded',
          'session_created_frontend_api_key_over_http',
          'api_key_reads_models_over_http',
          'api_key_completes_synthetic_text_over_http',
          'api_key_completes_synthetic_image_over_http',
          'disabled_frontend_key_is_rejected_over_http',
        ]
      : [
        'image_request_uses_account_scoped_native_key',
        'image_receipt_reconciles_exact_cost',
        'image_idempotency_replay_is_rejected',
        'image_replay_creates_no_second_debit',
      ]
  return {
    object: MANAGED_ACCEPTANCE_OBJECTS[type],
    status: 'passed',
    completed_at: new Date(Date.now() - 60_000).toISOString(),
    environment: 'test',
    isolation: 'isolated',
    assertions: assertions.map((name) => ({ name, passed: true })),
    safety: {
      provider_egress: false,
      real_payment: false,
      secrets_logged: false,
    },
  }
}

function files() {
  const directory = mkdtempSync(join(tmpdir(), 'managed-evidence-builder-'))
  directories.push(directory)
  const sandbox = join(directory, 'sandbox.json')
  const image = join(directory, 'image.json')
  const authenticated = join(directory, 'authenticated.json')
  writeFileSync(sandbox, JSON.stringify(rawArtifact('sandbox')), { mode: 0o600 })
  writeFileSync(image, JSON.stringify(rawArtifact('image')), { mode: 0o600 })
  writeFileSync(authenticated, JSON.stringify(rawArtifact('authenticated')), { mode: 0o600 })
  return { sandbox, authenticated, image }
}

function environment() {
  return {
    ...process.env,
    SUB2API_MANAGED_ENABLED: 'true',
    SUB2API_MANAGED_ENVIRONMENT: 'live',
    SUB2API_MANAGED_INSTANCE_ID: 'managed-live',
    SUB2API_MANAGED_API_BASE_URL: 'https://native.example.invalid/api/v1',
    SUB2API_MANAGED_ADMIN_KEY: 'admin-value-must-not-appear',
    SUB2API_MANAGED_SECRET: 'encryption-value-must-not-appear-anywhere',
    SUB2API_MANAGED_GROUP_ID: '7',
    SUB2API_MANAGED_MAX_REQUEST_COST_MICRO_USD: '1000000',
    MANAGED_SANDBOX_ACCEPTANCE_REF: 'acceptance/sandbox-2026-09-22',
    MANAGED_AUTHENTICATED_ACCEPTANCE_REF: 'acceptance/authenticated-2026-09-22',
    MANAGED_IMAGE_ACCEPTANCE_REF: 'acceptance/image-2026-09-22',
    SUB2API_MANAGED_IMAGE_MODELS_JSON: JSON.stringify([{
      id: 'openai/gpt-image-2',
      upstream_model: 'gpt-image-2',
      name: 'GPT Image 2',
      max_cost_micro_usd: 1_000_000,
      max_images: 4,
      allowed_sizes: ['1024x1024'],
      allowed_qualities: ['high'],
    }]),
  }
}

describe('managed acceptance evidence builder CLI', () => {
  it('uses only explicit artifact files and prints a pinned manifest', () => {
    const input = files()
    const env = environment()
    const result = spawnSync(process.execPath, [
      '--import', 'tsx', script,
      '--sandbox-file', input.sandbox,
      '--authenticated-file', input.authenticated,
      '--image-file', input.image,
    ], { encoding: 'utf8', env })
    expect(result.status).toBe(0)
    const report = JSON.parse(result.stdout)
    expect(report).toMatchObject({
      object: 'managed_acceptance_evidence_manifest_build',
      valid: true,
      manifest: { schema: 'wheelrouter.managed-acceptance-evidence.v1' },
      side_effects: {
        exposes_artifact_content: false,
        exposes_secret_values: false,
        runs_acceptance_harness: false,
        writes_files: false,
      },
    })
    expect(report.manifest_sha256).toMatch(/^[a-f0-9]{64}$/)
    expect(JSON.parse(report.manifest_json)).toEqual(report.manifest)
    expect(result.stdout).not.toContain(input.sandbox)
    expect(result.stdout).not.toContain(input.image)
    expect(result.stdout).not.toContain(input.authenticated)
    expect(result.stdout).not.toContain(env.SUB2API_MANAGED_ADMIN_KEY)
    expect(result.stdout).not.toContain('image_receipt_reconciles_exact_cost')
  })

  it('derives image evidence from one explicitly named combined sandbox artifact', () => {
    const input = files()
    writeFileSync(input.sandbox, JSON.stringify(rawArtifact('sandbox', true)), { mode: 0o600 })
    const baseEnvironment = environment()
    const env = {
      ...baseEnvironment,
      MANAGED_IMAGE_ACCEPTANCE_REF: baseEnvironment.MANAGED_SANDBOX_ACCEPTANCE_REF,
    }
    const result = spawnSync(process.execPath, [
      '--import', 'tsx', script,
      '--sandbox-file', input.sandbox,
      '--authenticated-file', input.authenticated,
    ], { encoding: 'utf8', env })

    expect(result.status).toBe(0)
    const report = JSON.parse(result.stdout)
    expect(report.manifest.evidence).toHaveLength(3)
    expect(report.manifest.evidence[0].content_sha256)
      .toBe(report.manifest.evidence[2].content_sha256)
    expect(report.manifest.evidence[0].subject_sha256)
      .not.toBe(report.manifest.evidence[2].subject_sha256)
    expect(result.stdout).not.toContain(input.sandbox)
  })

  it('refuses one sandbox artifact without complete image assertions', () => {
    const input = files()
    const result = spawnSync(process.execPath, [
      '--import', 'tsx', script,
      '--sandbox-file', input.sandbox,
      '--authenticated-file', input.authenticated,
    ], { encoding: 'utf8', env: environment() })

    expect(result.status).toBe(1)
    expect(JSON.parse(result.stdout)).toMatchObject({
      valid: false,
      blocker: 'managed_acceptance_evidence_image_assertions_missing',
    })
  })

  it('fails closed without the separately named authenticated artifact', () => {
    const input = files()
    const result = spawnSync(process.execPath, [
      '--import', 'tsx', script,
      '--sandbox-file', input.sandbox,
      '--image-file', input.image,
    ], { encoding: 'utf8', env: environment() })
    expect(result.status).toBe(1)
    expect(JSON.parse(result.stdout)).toMatchObject({
      valid: false,
      blocker: 'managed_acceptance_evidence_files_required',
    })
  })

  it('fails closed without both named file arguments', () => {
    const input = files()
    const result = spawnSync(process.execPath, [
      '--import', 'tsx', script, input.sandbox, input.image,
    ], { encoding: 'utf8', env: environment() })
    expect(result.status).toBe(1)
    expect(JSON.parse(result.stdout)).toMatchObject({
      valid: false,
      blocker: 'managed_acceptance_evidence_files_required',
    })
    expect(result.stdout).not.toContain(input.sandbox)
  })

  it.each(['symlink', 'hardlink', 'empty', 'oversized'] as const)(
    'rejects an unsafe %s artifact without echoing its path',
    (kind) => {
      const input = files()
      const unsafe = join(
        mkdtempSync(join(tmpdir(), 'managed-evidence-unsafe-')),
        `${kind}.json`,
      )
      directories.push(dirname(unsafe))
      if (kind === 'symlink') symlinkSync(input.sandbox, unsafe)
      if (kind === 'hardlink') linkSync(input.sandbox, unsafe)
      if (kind === 'empty') writeFileSync(unsafe, '', { mode: 0o600 })
      if (kind === 'oversized') {
        writeFileSync(unsafe, Buffer.alloc(256 * 1024 + 1, 0x20), { mode: 0o600 })
      }

      const result = spawnSync(process.execPath, [
        '--import', 'tsx', script,
        '--sandbox-file', unsafe,
        '--authenticated-file', input.authenticated,
        '--image-file', input.image,
      ], { encoding: 'utf8', env: environment() })

      expect(result.status).toBe(1)
      expect(JSON.parse(result.stdout)).toMatchObject({
        valid: false,
        blocker: 'managed_acceptance_artifact_invalid',
      })
      expect(result.stdout).not.toContain(unsafe)
    },
  )
})
