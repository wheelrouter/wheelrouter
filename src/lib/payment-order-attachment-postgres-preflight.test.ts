import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { afterAll, describe, expect, it } from 'vitest'

const root = fileURLToPath(new URL('../../', import.meta.url))
const directory = mkdtempSync(join(tmpdir(), 'agw-payment-attachment-preflight-'))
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

const privateMarker = 'private-payment-attachment-preflight-fixture'
const safeShape = `postgresql://fixture:${privateMarker}@127.0.0.1/agw_test_payment_attachment`
const object = 'payment_order_attachment_postgres_smoke'

function runSmoke(target: string | undefined, args: string[] = [], nodeEnv = 'test') {
  const result = spawnSync(process.execPath, [
    '--import', pathToFileURL(guard).href,
    '--import', 'tsx',
    'scripts/smoke/payment-order-attachment-postgres.ts',
    ...args,
  ], {
    cwd: root,
    encoding: 'utf8',
    timeout: 10_000,
    // Runtime database URLs never authorize the smoke, even when named test.
    // Inherit no credentials, NODE_OPTIONS, or other parent environment settings.
    env: {
      PATH: process.env.PATH,
      NODE_ENV: nodeEnv,
      DATABASE_URL: safeShape,
      TEST_DATABASE_URL: safeShape,
      ...(target === undefined ? {} : { PAYMENT_ORDER_ATTACHMENT_DATABASE_URL: target }),
    },
  })
  expect(result.error).toBeUndefined()
  expect(result.stderr).toBe('')
  expect(result.stdout).not.toContain('UNEXPECTED_NETWORK')
  expect(result.stdout).not.toContain(privateMarker)
  expect(result.stdout).not.toContain(safeShape)
  expect(JSON.parse(result.stdout)).toMatchObject({
    provider_requests: 0,
    stripe_requests: 0,
    blocked_http_requests: 0,
  })
  return result
}

describe('Payment order attachment PostgreSQL smoke target safety', () => {
  it.each([
    ['missing explicit target', undefined],
    ['blank explicit target', '  '],
    ['application database', safeShape.replace('agw_test_payment_attachment', 'wheelrouter')],
    ['remote host', safeShape.replace('127.0.0.1', 'db.example.invalid')],
    ['query connection override', `${safeShape}?host=db.example.invalid`],
    ['empty query delimiter', `${safeShape}?`],
    ['fragment', `${safeShape}#${privateMarker}`],
    ['empty fragment delimiter', `${safeShape}#`],
    ['wrong protocol', safeShape.replace('postgresql:', 'https:')],
    ['malformed target', privateMarker],
  ])('rejects %s before connecting, without exposing values', (_name, target) => {
    const result = runSmoke(target)
    expect(result.status).toBe(2)
    expect(JSON.parse(result.stdout)).toMatchObject({
      object,
      passed: false,
      database_connections: 0,
    })
  })

  it.each([
    { mode: 'acceptance', args: [] },
    { mode: 'preflight', args: ['--preflight'] },
  ])('rejects a safe-shaped production target in $mode mode before connecting', ({ args }) => {
    const result = runSmoke(safeShape, args, 'production')
    expect(result.status).toBe(2)
    expect(JSON.parse(result.stdout)).toMatchObject({
      object,
      passed: false,
      database_connections: 0,
    })
  })

  it('reports a valid explicit target ready in --preflight without networking', () => {
    const result = runSmoke(safeShape, ['--preflight'])
    expect(result.status).toBe(0)
    expect(JSON.parse(result.stdout)).toMatchObject({
      object,
      ready: true,
      database_connections: 0,
    })
  })
})
