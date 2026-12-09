import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import { MANAGED_ACCEPTANCE_OBJECTS } from './managed-acceptance-artifact'

const temporaryDirectories: string[] = []
const script = 'scripts/check-managed-acceptance-artifact.ts'

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { force: true, recursive: true })
  }
})

function validImageArtifact() {
  return {
    object: MANAGED_ACCEPTANCE_OBJECTS.image,
    status: 'passed',
    completed_at: '2026-09-20T10:00:00.000Z',
    environment: 'test',
    isolation: 'isolated',
    assertions: [
      'image_request_uses_account_scoped_native_key',
      'image_receipt_reconciles_exact_cost',
      'image_idempotency_replay_is_rejected',
      'image_replay_creates_no_second_debit',
    ].map((name) => ({ name, passed: true })),
    safety: {
      provider_egress: false,
      real_payment: false,
      secrets_logged: false,
    },
  }
}

function artifactFile(value: unknown) {
  const directory = mkdtempSync(join(tmpdir(), 'managed-acceptance-artifact-'))
  temporaryDirectories.push(directory)
  const file = join(directory, 'artifact.json')
  writeFileSync(file, JSON.stringify(value), { encoding: 'utf8', mode: 0o600 })
  return file
}

describe('managed acceptance artifact file check', () => {
  it('prints only safe normalized metadata for an explicit file', () => {
    const file = artifactFile(validImageArtifact())
    const stdout = execFileSync(
      process.execPath,
      ['--import', 'tsx', script, '--file', file],
      { encoding: 'utf8' },
    )
    const report = JSON.parse(stdout)

    expect(report).toMatchObject({
      object: 'managed_acceptance_artifact_import',
      valid: true,
      metadata: {
        assertionCount: 4,
        object: MANAGED_ACCEPTANCE_OBJECTS.image,
        status: 'passed',
        type: 'image',
      },
    })
    expect(report.metadata.contentSha256).toMatch(/^[a-f0-9]{64}$/)
    expect(stdout).not.toContain(file)
    expect(stdout).not.toContain('image_receipt_reconciles_exact_cost')
  })

  it('requires --file and never treats a positional path as input', () => {
    const file = artifactFile(validImageArtifact())
    const result = spawnSync(process.execPath, ['--import', 'tsx', script, file], {
      encoding: 'utf8',
    })

    expect(result.status).toBe(1)
    expect(JSON.parse(result.stdout)).toMatchObject({
      valid: false,
      blocker: 'managed_acceptance_artifact_file_required',
    })
    expect(result.stdout).not.toContain(file)
  })

  it('does not echo artifact content or secret values on rejection', () => {
    const secret = 'never-print-this-cookie-value'
    const file = artifactFile({ ...validImageArtifact(), session_cookie: secret })
    const result = spawnSync(
      process.execPath,
      ['--import', 'tsx', script, '--file', file],
      { encoding: 'utf8' },
    )

    expect(result.status).toBe(1)
    expect(JSON.parse(result.stdout)).toMatchObject({
      valid: false,
      blocker: 'managed_acceptance_artifact_secret_field',
    })
    expect(result.stdout).not.toContain(secret)
    expect(result.stdout).not.toContain(file)
  })
})
