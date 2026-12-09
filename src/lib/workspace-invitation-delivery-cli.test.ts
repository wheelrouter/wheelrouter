import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it, vi } from 'vitest'

import {
  parseWorkspaceInvitationDeliveryArgs,
  runWorkspaceInvitationDeliveryCli,
} from '../../scripts/run-workspace-invitation-deliveries'

describe('workspace invitation delivery CLI', () => {
  it('uses a bounded default batch and emits a successful JSON summary', async () => {
    const lines: Array<string> = []
    const retryDeliveries = vi.fn(
      async (): Promise<Array<'sent' | 'unavailable'>> => ['sent', 'sent'],
    )

    await expect(
      runWorkspaceInvitationDeliveryCli([], {
        retryDeliveries,
        write: (line) => lines.push(line),
      }),
    ).resolves.toBe(0)
    expect(retryDeliveries).toHaveBeenCalledWith(20)
    expect(JSON.parse(lines[0] ?? '')).toEqual({
      attempted: 2,
      command: 'workspace-invitation-deliveries',
      failed: 0,
      limit: 20,
      ok: true,
      sent: 2,
      unavailable: 0,
    })
  })

  it('returns a non-zero exit code when any delivery is unavailable', async () => {
    const lines: Array<string> = []

    await expect(
      runWorkspaceInvitationDeliveryCli(['--limit', '3'], {
        retryDeliveries: async () => ['sent', 'unavailable', 'sent'],
        write: (line) => lines.push(line),
      }),
    ).resolves.toBe(1)
    expect(JSON.parse(lines[0] ?? '')).toMatchObject({
      attempted: 3,
      failed: 1,
      limit: 3,
      ok: false,
      sent: 2,
      unavailable: 1,
    })
  })

  it('emits JSON and fails when the worker throws', async () => {
    const lines: Array<string> = []

    await expect(
      runWorkspaceInvitationDeliveryCli(['--limit=7'], {
        retryDeliveries: async () => {
          throw new Error('database unavailable')
        },
        write: (line) => lines.push(line),
      }),
    ).resolves.toBe(1)
    expect(JSON.parse(lines[0] ?? '')).toMatchObject({
      error: 'database unavailable',
      failed: 1,
      limit: 7,
      ok: false,
    })
  })

  it('rejects invalid limits before invoking the worker', async () => {
    expect(() => parseWorkspaceInvitationDeliveryArgs(['--limit=0'])).toThrow(
      'integer from 1 to 100',
    )
    expect(() => parseWorkspaceInvitationDeliveryArgs(['--limit=101'])).toThrow(
      'integer from 1 to 100',
    )
    expect(() => parseWorkspaceInvitationDeliveryArgs(['--unknown'])).toThrow(
      'Usage:',
    )
  })

  it('sets a non-zero process exit and keeps invalid-argument output as JSON', () => {
    const scriptPath = fileURLToPath(
      new URL('../../scripts/run-workspace-invitation-deliveries.ts', import.meta.url),
    )
    const result = spawnSync(
      process.execPath,
      ['--import', 'tsx', scriptPath, '--limit=0'],
      { encoding: 'utf8' },
    )

    expect(result.status).toBe(1)
    expect(JSON.parse(result.stdout)).toMatchObject({
      failed: 1,
      ok: false,
    })
    expect(result.stderr).toBe('')
  })

  it('registers the schedulable package command', () => {
    const packageJson = JSON.parse(
      readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
    ) as { scripts: Record<string, string> }

    expect(packageJson.scripts['workspace-invitations:deliver']).toBe(
      'tsx scripts/run-workspace-invitation-deliveries.ts',
    )
  })
})
