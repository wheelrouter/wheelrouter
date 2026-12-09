import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { afterAll, describe, expect, it } from 'vitest'

const root = fileURLToPath(new URL('../../', import.meta.url))
const directory = mkdtempSync(join(tmpdir(), 'agw-retry-preflight-'))
const guard = join(directory, 'deny-network.mjs')
writeFileSync(guard, `
import net from 'node:net';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
const tsxPipe = join(tmpdir(), 'tsx-' + (process.geteuid?.() ?? userInfo().username), process.ppid + '.pipe');
net.Socket.prototype.connect = function (...args) {
  const options = Array.isArray(args[0]) ? args[0][0] : args[0];
  // tsx probes its parent's local IPC pipe even with an empty entry point.
  // Deny that probe too, but don't confuse it with a database/network attempt.
  if (options?.path === tsxPipe) throw new Error('Loader IPC forbidden');
  process.stderr.write('UNEXPECTED_NETWORK');
  throw new Error('Network forbidden during preflight');
};
globalThis.fetch = async () => {
  process.stderr.write('UNEXPECTED_NETWORK');
  throw new Error('Network forbidden during preflight');
};
`)
afterAll(() => rmSync(directory, { recursive: true, force: true }))

const privateMarker = 'private-preflight-fixture'
const safeShape = `postgresql://fixture:${privateMarker}@127.0.0.1/agw_test_retry`

describe('Provider Channel retry PostgreSQL smoke target safety', () => {
  it.each([
    ['missing explicit target', undefined],
    ['blank explicit target', '  '],
    ['application database', safeShape.replace('agw_test_retry', 'wheelrouter')],
    ['remote host', safeShape.replace('127.0.0.1', 'db.example.invalid')],
    ['query connection override', `${safeShape}?host=db.example.invalid`],
    ['empty query delimiter', `${safeShape}?`],
    ['fragment', `${safeShape}#${privateMarker}`],
    ['empty fragment delimiter', `${safeShape}#`],
    ['wrong protocol', safeShape.replace('postgresql:', 'https:')],
    ['malformed target', privateMarker],
  ])('rejects %s before connecting, without exposing values', (_name, target) => {
    const result = spawnSync(process.execPath, [
      '--import', pathToFileURL(guard).href,
      '--import', 'tsx',
      'scripts/smoke/provider-channel-retry-finalization-postgres.ts',
    ], {
      cwd: root,
      encoding: 'utf8',
      timeout: 10_000,
      // An ordinary runtime URL, even one named test, is never authorization
      // to mutate a database. No parent environment credentials are inherited.
      env: {
        PATH: process.env.PATH,
        DATABASE_URL: safeShape,
        TEST_DATABASE_URL: safeShape,
        ...(target === undefined ? {} : { PROVIDER_CHANNEL_RETRY_DATABASE_URL: target }),
      },
    })
    expect(result.error).toBeUndefined()
    expect(result.status).toBe(2)
    expect(result.stderr).toBe('')
    expect(JSON.parse(result.stdout)).toMatchObject({
      passed: false,
      database_connections: 0,
    })
    expect(result.stdout).not.toContain(privateMarker)
    expect(result.stdout).not.toContain(safeShape)
  })
})
