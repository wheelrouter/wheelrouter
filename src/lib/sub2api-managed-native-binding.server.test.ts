import { describe, expect, it, vi } from 'vitest'

import { bindManagedNativeRequest, type ManagedNativeBindingInput } from './sub2api-managed-native-binding.server'

const config = {
  adminKey: 'test-admin', environment: 'test' as const, groupId: 1, instanceId: 'sandbox-bind',
  maxRequestCostMicroUsd: 1_000_000, origin: 'http://127.0.0.1:8091',
  secret: 'test-only-managed-secret-at-least-32-chars',
}
const input: ManagedNativeBindingInput = {
  environment: 'test', generationId: 'gen_1', instanceId: 'sandbox-bind', nativeKeyId: 7,
  nativeRequestId: 'native_1', nativeUserId: 4, wheelrouterRequestId: 'req_1',
}
const target = {
  apiType: 'completions', nativeEnvironment: 'test' as const, nativeInstanceId: 'sandbox-bind',
  nativeKeyId: 7, nativeRequestId: 'req_1', nativeUserId: 4, providerRequestId: null,
  streamAccountingState: 'pending',
}

describe('managed native lost-header binding', () => {
  it('verifies exact ownership before binding and only then polls the receipt reconciler', async () => {
    const verifyReceipt = vi.fn().mockResolvedValue(undefined)
    const bind = vi.fn().mockResolvedValue('bound')
    const reconcile = vi.fn().mockResolvedValue('finalized')
    await expect(bindManagedNativeRequest(input, config, {
      loadTarget: vi.fn().mockResolvedValue(target), verifyReceipt, bind, reconcile,
    })).resolves.toEqual({ binding: 'bound', reconciliation: 'finalized' })
    expect(verifyReceipt).toHaveBeenCalledWith(target, input, config)
    expect(bind).toHaveBeenCalledWith(input, 'client:native_1')
    expect(reconcile).toHaveBeenCalledWith('gen_1', config)
    expect(verifyReceipt.mock.invocationCallOrder[0]).toBeLessThan(bind.mock.invocationCallOrder[0])
    expect(bind.mock.invocationCallOrder[0]).toBeLessThan(reconcile.mock.invocationCallOrder[0])
  })

  it('rejects ownership mismatch without binding, guessing, or reconciling', async () => {
    const bind = vi.fn(), reconcile = vi.fn(), verifyReceipt = vi.fn()
    await expect(bindManagedNativeRequest({ ...input, nativeUserId: 99 }, config, {
      loadTarget: vi.fn().mockResolvedValue(target), verifyReceipt, bind, reconcile,
    })).rejects.toThrow('managed_native_binding_ownership_mismatch')
    expect(verifyReceipt).not.toHaveBeenCalled()
    expect(bind).not.toHaveBeenCalled()
    expect(reconcile).not.toHaveBeenCalled()
  })

  it('does not bind when exact native receipt proof is absent', async () => {
    const bind = vi.fn(), reconcile = vi.fn()
    await expect(bindManagedNativeRequest(input, config, {
      loadTarget: vi.fn().mockResolvedValue(target),
      verifyReceipt: vi.fn().mockRejectedValue(new Error('managed_native_binding_receipt_not_found')),
      bind, reconcile,
    })).rejects.toThrow('managed_native_binding_receipt_not_found')
    expect(bind).not.toHaveBeenCalled()
    expect(reconcile).not.toHaveBeenCalled()
  })

  it('is idempotent for the same native id and rejects a conflicting binding', async () => {
    const common = { verifyReceipt: vi.fn().mockResolvedValue(undefined), reconcile: vi.fn().mockResolvedValue('pending') }
    await expect(bindManagedNativeRequest(input, config, {
      ...common, loadTarget: vi.fn().mockResolvedValue({ ...target, providerRequestId: 'client:native_1' }),
      bind: vi.fn().mockResolvedValue('already_bound'),
    })).resolves.toEqual({ binding: 'already_bound', reconciliation: 'pending' })
    await expect(bindManagedNativeRequest(input, config, {
      ...common, loadTarget: vi.fn().mockResolvedValue({ ...target, providerRequestId: 'client:other' }),
      bind: vi.fn(),
    })).rejects.toThrow('managed_native_binding_conflict')
  })
})
