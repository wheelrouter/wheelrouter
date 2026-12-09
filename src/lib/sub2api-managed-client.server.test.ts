import { describe, expect, it, vi } from 'vitest'
import { createManagedCoreClient, openManagedSecret, readManagedCoreConfig, sealManagedSecret, type ManagedCoreConfig } from './sub2api-managed-client.server'

const env = {
  SUB2API_MANAGED_ENABLED: 'true', SUB2API_MANAGED_ENVIRONMENT: 'test',
  SUB2API_MANAGED_INSTANCE_ID: 'sandbox-fixture', SUB2API_MANAGED_API_BASE_URL: 'http://127.0.0.1:8091/api/v1',
  SUB2API_MANAGED_GROUP_ID: '2', SUB2API_MANAGED_SANDBOX: 'isolated',
  SUB2API_MANAGED_MAX_REQUEST_COST_MICRO_USD: '1000000',
  SUB2API_MANAGED_ADMIN_KEY: 'fixture-admin', SUB2API_MANAGED_SECRET: 'fixture-encryption-secret-at-least-32-characters',
}
const config: ManagedCoreConfig = readManagedCoreConfig(env)!
const nativeUser = { id: 7, email: 'random@accounts.wheelrouter.invalid', role: 'user', status: 'active', balance: 0 }
const ok = (data: unknown) => Response.json({ code: 0, data })

describe('managed core identity and credential seam', () => {
  it('stays disabled without explicit managed mode, never reads shared key', () => {
    expect(readManagedCoreConfig({ SUB2API_ENABLED: 'true', SUB2API_API_KEY: 'shared' })).toBeNull()
  })
  it.each([
    { SUB2API_MANAGED_API_BASE_URL: 'http://127.0.0.1:8088/api/v1' },
    { SUB2API_MANAGED_INSTANCE_ID: 'production' },
    { SUB2API_MANAGED_SANDBOX: '' },
    { SUB2API_MANAGED_API_BASE_URL: 'https://native.example/api/v1' },
    { SUB2API_MANAGED_GROUP_ID: '-1' },
    { SUB2API_MANAGED_MAX_REQUEST_COST_MICRO_USD: '0' },
    { SUB2API_MANAGED_MAX_REQUEST_COST_MICRO_USD: 'not-a-number' },
    { SUB2API_MANAGED_SECRET: 'short' },
    { SUB2API_MANAGED_API_BASE_URL: 'http://user:pass@127.0.0.1:8091/api/v1' },
  ])('rejects unsafe target configuration %j', patch => {
    expect(() => readManagedCoreConfig({ ...env, ...patch })).toThrow()
  })
  it('encrypts secrets with user/key, environment and instance binding', () => {
    const sealed = sealManagedSecret('fixture-password', 'alice', config)
    expect(sealed).not.toContain('fixture-password')
    expect(openManagedSecret(sealed, 'alice', config)).toBe('fixture-password')
    expect(() => openManagedSecret(sealed, 'bob', config)).toThrow('secret_unavailable')
    expect(() => openManagedSecret(sealed, 'alice', { ...config, environment: 'live' })).toThrow()
    expect(() => openManagedSecret(sealed, 'alice', { ...config, instanceId: 'other' })).toThrow()
  })
  it('requires password proof after create conflict and never sends admin key to login', async () => {
    const transport = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 409 }))
      .mockResolvedValueOnce(ok({ access_token: 'fixture-user-token', user: nativeUser }))
    const result = await createManagedCoreClient(config, transport).provision({
      email: nativeUser.email, password: 'fixture-password', localUserId: 'alice',
    })
    expect(result.user.id).toBe(7)
    const init = transport.mock.calls[1][1]!
    expect(new Headers(init.headers).has('x-api-key')).toBe(false)
    expect(init.redirect).toBe('error')
    const create = JSON.parse(String(transport.mock.calls[0][1]!.body))
    expect(create).toMatchObject({ balance: 0, role: 'user', restrict_public_groups: true, allowed_groups: [2] })
  })
  it('does not reinterpret a compliance acknowledgement as permission to retry or bypass', async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 423 }))
    await expect(createManagedCoreClient(config, transport).provision({ email: nativeUser.email, password: 'fixture', localUserId: 'alice' })).rejects.toThrow()
    expect(transport).toHaveBeenCalledTimes(1)
  })
  it('rejects email-only adoption, admin identity and disabled identity', async () => {
    for (const patch of [{ email: 'other@example.invalid' }, { role: 'admin' }, { status: 'disabled' }]) {
      const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(ok({})).mockResolvedValueOnce(ok({ access_token: 'fixture', user: { ...nativeUser, ...patch } }))
      await expect(createManagedCoreClient(config, transport).provision({ email: nativeUser.email, password: 'fixture', localUserId: 'alice' })).rejects.toThrow('identity_mismatch')
    }
  })
  it('paginates native keys instead of trusting the unsupported admin search parameter', async () => {
    const key = { id: 201, key: 'wanted', user_id: 7, group_id: 2, status: 'active', name: 'name' }
    const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(ok({ items: [], total: 101 })).mockResolvedValueOnce(ok({ items: [key], total: 101 }))
    expect(await createManagedCoreClient(config, transport).findKey(7, 'wanted')).toEqual(key)
    expect(String(transport.mock.calls[1][0])).toContain('page=2')
  })
  it('uses an idempotent atomic native balance adjustment', async () => {
    const transport = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(ok({ items: [], total: 0 }))
      .mockResolvedValueOnce(ok({ ...nativeUser, balance: 3.75 }))
    await createManagedCoreClient(config, transport).adjustBalance({
      amountMicroUsd: 1_250_000,
      idempotencyKey: 'wradj-fixture-1',
      notes: 'WheelRouter refund re_fixture offset 0',
      operation: 'subtract',
      userId: 7,
    })
    const [url, init] = transport.mock.calls[1]
    expect(url).toBe('http://127.0.0.1:8091/api/v1/admin/users/7/balance')
    expect(new Headers(init?.headers).get('idempotency-key')).toBe('wradj-fixture-1')
    expect(JSON.parse(String(init?.body))).toEqual({
      balance: 1.25,
      operation: 'subtract',
      notes: 'WheelRouter refund re_fixture offset 0',
    })
  })
  it('recovers a lost adjustment response from durable native history', async () => {
    const proof = { id: 9, notes: 'WheelRouter dispute dp_fixture offset 0', status: 'used',
      type: 'admin_balance', used_by: 7, value: -2 }
    const transport = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(ok({ items: [], total: 0 }))
      .mockRejectedValueOnce(new Error('response lost'))
      .mockResolvedValueOnce(ok({ items: [proof], total: 1 }))
    await expect(createManagedCoreClient(config, transport).adjustBalance({
      amountMicroUsd: 2_000_000,
      idempotencyKey: 'wradj-fixture-2',
      notes: proof.notes,
      operation: 'subtract',
      userId: 7,
    })).resolves.toEqual({ recovered: true })
    expect(transport).toHaveBeenCalledTimes(3)
  })
  it('rejects durable proof with a different amount or owner', async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValueOnce(ok({ items: [{
      id: 9, notes: 'WheelRouter refund re_fixture offset 0', status: 'used',
      type: 'admin_balance', used_by: 8, value: -1,
    }], total: 1 }))
    await expect(createManagedCoreClient(config, transport).adjustBalance({
      amountMicroUsd: 1_000_000,
      idempotencyKey: 'wradj-fixture-3',
      notes: 'WheelRouter refund re_fixture offset 0',
      operation: 'subtract',
      userId: 7,
    })).rejects.toThrow('adjustment_mismatch')
    expect(transport).toHaveBeenCalledOnce()
  })
})
