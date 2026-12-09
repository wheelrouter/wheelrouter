import { spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '../..')
const script = join(
  root,
  'scripts/check-chat-room-retention-scheduler-config.ts',
)
const tsx = join(root, 'node_modules/tsx/dist/cli.mjs')
const sentinelSecret = 'sentinel-chat-retention-secret-1234567890'

describe('chat room retention scheduler readiness CLI', () => {
  it('reports a clean environment as disabled without leaking a secret', () => {
    const result = run({}, [], { CHAT_ROOM_UNRELATED_SECRET: sentinelSecret })

    expect(result.status).toBe(0)
    expect(readOutput(result)).toEqual({
      batch_limit: null,
      object: 'chat_room_retention_scheduler_readiness',
      policy_configured: false,
      scheduler_enabled: false,
      secret_configured: false,
      status: 'disabled',
      tombstone_cleanup_configured: false,
    })
    expect(result.stdout).not.toContain(sentinelSecret)
    expect(result.stderr).not.toContain(sentinelSecret)
  })

  it('fails required mode when the scheduler is disabled', () => {
    const result = run({}, ['--require-enabled'])

    expect(result.status).toBe(1)
    expect(readOutput(result)).toMatchObject({
      object: 'chat_room_retention_scheduler_readiness',
      scheduler_enabled: false,
      status: 'disabled',
    })
  })

  it('reports a complete scheduler policy as ready and redacts its secret', () => {
    const result = run({
      CHAT_ROOM_RETENTION_DAYS: '30',
      CHAT_ROOM_RETENTION_SCHEDULER_BATCH_LIMIT: '25',
      CHAT_ROOM_RETENTION_SCHEDULER_ENABLED: 'true',
      CHAT_ROOM_RETENTION_SCHEDULER_SECRET: sentinelSecret,
      CHAT_ROOM_TOMBSTONE_RETENTION_DAYS: '90',
    })

    expect(result.status).toBe(0)
    expect(readOutput(result)).toEqual({
      batch_limit: 25,
      object: 'chat_room_retention_scheduler_readiness',
      policy_configured: true,
      scheduler_enabled: true,
      secret_configured: true,
      status: 'ready',
      tombstone_cleanup_configured: true,
    })
    expect(result.stdout).not.toContain(sentinelSecret)
    expect(result.stderr).not.toContain(sentinelSecret)
  })

  it.each([
    ['invalid retention duration', {
      CHAT_ROOM_RETENTION_DAYS: '30 days',
    }],
    ['invalid batch limit', {
      CHAT_ROOM_RETENTION_DAYS: '30',
      CHAT_ROOM_RETENTION_SCHEDULER_BATCH_LIMIT: '101',
    }],
    ['placeholder secret', {
      CHAT_ROOM_RETENTION_DAYS: '30',
      CHAT_ROOM_RETENTION_SCHEDULER_SECRET:
        'replace-me-with-a-real-secret-that-is-long-enough',
    }],
  ])('reports %s as invalid', (_name, overrides) => {
    const environment: NodeJS.ProcessEnv = {
      CHAT_ROOM_RETENTION_DAYS: '30',
      CHAT_ROOM_RETENTION_SCHEDULER_ENABLED: 'true',
      CHAT_ROOM_RETENTION_SCHEDULER_SECRET: sentinelSecret,
    }
    Object.assign(environment, overrides)
    const result = run(environment)

    expect(result.status).toBe(1)
    expect(readOutput(result)).toMatchObject({
      object: 'chat_room_retention_scheduler_readiness',
      scheduler_enabled: true,
      status: 'invalid',
    })
    expect(result.stdout).not.toContain(sentinelSecret)
    expect(result.stderr).not.toContain(sentinelSecret)
  })

  it('rejects unknown arguments with an invalid readiness result', () => {
    const result = run({}, ['--unknown'])

    expect(result.status).toBe(1)
    expect(readOutput(result)).toMatchObject({
      object: 'chat_room_retention_scheduler_readiness',
      status: 'invalid',
    })
  })
})

function run(
  environment: NodeJS.ProcessEnv,
  arguments_: string[] = [],
  ambientEnvironment: NodeJS.ProcessEnv = {},
) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('CHAT_ROOM_')),
  )

  return spawnSync(
    process.execPath,
    [tsx, script, ...arguments_],
    {
      cwd: root,
      encoding: 'utf8',
      env: { ...env, ...ambientEnvironment, ...environment },
    },
  )
}

function readOutput(result: ReturnType<typeof run>): Record<string, unknown> {
  expect(result.error).toBeUndefined()
  expect(result.signal).toBeNull()
  expect(result.stdout.trim()).not.toBe('')
  return JSON.parse(result.stdout) as Record<string, unknown>
}
