import { describe, expect, it, vi } from 'vitest'

import { handleManagedNativeBindingRequest } from './managed-native-binding-api.server'

const secret = 'test-only-random-operator-secret-123456789'
const core = {
  adminKey: 'admin', environment: 'test' as const, groupId: 1, instanceId: 'sandbox-bind',
  maxRequestCostMicroUsd: 1, origin: 'http://127.0.0.1:8091', secret: 'managed-secret-at-least-32-characters',
}
const body = {
  environment: 'test', generation_id: 'gen_1', instance_id: 'sandbox-bind', native_key_id: 7,
  native_request_id: 'native_1', native_user_id: 4, wheelrouter_request_id: 'req_1',
}

describe('managed native binding operator API', () => {
  it('is hidden while disabled and rejects invalid credentials', async () => {
    const disabled = await handleManagedNativeBindingRequest(new Request('http://localhost/api', { method: 'POST' }), {
      readBindingConfig: () => ({ enabled: false }), readCoreConfig: () => core,
    })
    expect(disabled.status).toBe(404)
    const unauthorized = await handleManagedNativeBindingRequest(new Request('http://localhost/api', {
      method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
    }), { readBindingConfig: () => ({ enabled: true, secret }), readCoreConfig: () => core })
    expect(unauthorized.status).toBe(401)
  })

  it('returns only redacted state after exact binding', async () => {
    const bind = vi.fn().mockResolvedValue({ binding: 'bound', reconciliation: 'finalized' })
    const response = await handleManagedNativeBindingRequest(new Request('http://localhost/api', {
      method: 'POST', body: JSON.stringify(body),
      headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
    }), { bind, readBindingConfig: () => ({ enabled: true, secret }), readCoreConfig: () => core })
    expect(response.status).toBe(200)
    const text = await response.text()
    expect(JSON.parse(text)).toEqual({ object: 'managed_native_binding', binding: 'bound', reconciliation: 'finalized' })
    expect(text).not.toContain('native_1')
    expect(text).not.toContain('req_1')
  })
})
