import { describe, expect, it } from 'vitest'
import {
  createManagedSpendBudgetWithStore,
  type ManagedSpendScope,
  type ManagedSpendReservation,
  type ManagedSpendStore,
} from './managed-spend-budget.server'

const target = { instanceId: 'sandbox-budget', environment: 'test' as const, origin: 'http://127.0.0.1:8091', groupId: 1 }
const scopeInput = { scopeId: 'pilot', target, capUsd: '5' }
const reserveInput = {
  scopeId: 'pilot', target, requestId: 'request-1', generationId: 'generation-1',
  apiKeyId: 'key-1', userId: 'user-1', nativeUserId: 1, nativeKeyId: 1,
  modelId: 'openai/test', priceEvidenceRef: 'test/native-price-v1',
  priceEvidenceSha256: 'a'.repeat(64), upperBoundUsd: '0.1000000001',
}
const receiptInput = {
  ...reserveInput, nativeRequestId: 'client:native-1', nativeReceiptId: 1,
  actualCostUsd: '0.0000000001',
}

// A transactional repository fake keeps tests at the service interface. Real
// PostgreSQL locking and constraints are verified by the separate PG harness.
function fixture() {
  let scopes = new Map<string, ManagedSpendScope>()
  let reservations = new Map<string, ManagedSpendReservation>()
  const store: ManagedSpendStore = {
    async transaction(work) {
      const nextScopes = structuredClone(scopes)
      const nextReservations = structuredClone(reservations)
      const key = (scopeId: string, requestId: string) => `${scopeId}:${requestId}`
      const result = await work({
        lockScope: async id => nextScopes.get(id) ?? null,
        insertScope: async row => {
          if (nextScopes.has(row.scopeId) || [...nextScopes.values()].some(s =>
            s.instanceId === row.instanceId && s.environment === row.environment && s.origin === row.origin && s.groupId === row.groupId)) return false
          nextScopes.set(row.scopeId, row)
          return true
        },
        saveScope: async row => { nextScopes.set(row.scopeId, row) },
        readReservation: async (scopeId, requestId) => nextReservations.get(key(scopeId, requestId)) ?? null,
        findReceipt: async (scopeId, receiptId) => [...nextReservations.values()].find(r => r.scopeId === scopeId && r.nativeReceiptId === receiptId) ?? null,
        insertReservation: async row => { nextReservations.set(key(row.scopeId, row.requestId), row) },
        saveReservation: async row => { nextReservations.set(key(row.scopeId, row.requestId), row) },
      })
      scopes = nextScopes
      reservations = nextReservations
      return structuredClone(result)
    },
  }
  return createManagedSpendBudgetWithStore(store)
}

describe('managed native spend budget', () => {
  it('reserves exact native USD without changing the explicit scope cap or duplicating a request', async () => {
    const budget = fixture()
    await budget.createScope(scopeInput)
    const first = await budget.reserve(reserveInput)
    expect(first.created).toBe(true)
    expect(first.scope).toMatchObject({ capUsd: '5.0000000000', heldUsd: '0.1000000001', spentUsd: '0.0000000000' })
    expect((await budget.reserve(reserveInput)).created).toBe(false)
    expect((await budget.readScope(scopeInput)).heldUsd).toBe('0.1000000001')
    await expect(budget.createScope({ ...scopeInput, capUsd: '10' })).rejects.toMatchObject({ code: 'managed_spend_scope_conflict' })
    await expect(budget.reserve({ ...reserveInput, upperBoundUsd: '0.2' })).rejects.toMatchObject({ code: 'managed_spend_reservation_conflict' })
  })

  it('releases only an undispatched hold and never recycles a request identity', async () => {
    const budget = fixture()
    await budget.createScope(scopeInput)
    await budget.reserve(reserveInput)
    expect((await budget.release(reserveInput)).changed).toBe(true)
    expect((await budget.release(reserveInput)).changed).toBe(false)
    expect((await budget.readScope(scopeInput)).heldUsd).toBe('0.0000000000')
    expect((await budget.reserve(reserveInput)).created).toBe(false)
    await expect(budget.markDispatched(reserveInput)).rejects.toMatchObject({ code: 'managed_spend_state_conflict' })
    const second = { ...reserveInput, requestId: 'request-2', generationId: 'generation-2' }
    await budget.reserve(second)
    await budget.markDispatched(second)
    expect((await budget.markDispatched(second)).changed).toBe(false)
    await budget.markPending(second)
    await expect(budget.release(second)).rejects.toMatchObject({ code: 'managed_spend_state_conflict' })
    expect((await budget.readScope(scopeInput)).heldUsd).toBe('0.1000000001')
  })

  it('settles a bound native receipt once, retaining ten-decimal precision and rejecting conflicts', async () => {
    const budget = fixture()
    await budget.createScope(scopeInput)
    await budget.reserve(reserveInput)
    await expect(budget.settleReceipt(receiptInput)).rejects.toMatchObject({ code: 'managed_spend_receipt_conflict' })
    await budget.markDispatched(reserveInput)
    await budget.markPending(reserveInput)
    await budget.bindNativeRequest(receiptInput)
    await expect(budget.settleReceipt({ ...receiptInput, nativeKeyId: 2 })).rejects.toMatchObject({ code: 'managed_spend_receipt_conflict' })
    await expect(budget.settleReceipt({ ...receiptInput, nativeRequestId: 'client:wrong' })).rejects.toMatchObject({ code: 'managed_spend_receipt_conflict' })
    const result = await budget.settleReceipt(receiptInput)
    expect(result).toMatchObject({ changed: true, scope: { spentUsd: '0.0000000001', heldUsd: '0.0000000000', status: 'active' }, reservation: { state: 'settled' } })
    expect((await budget.settleReceipt(receiptInput)).changed).toBe(false)
    await expect(budget.settleReceipt({ ...receiptInput, actualCostUsd: '0.2' })).rejects.toMatchObject({ code: 'managed_spend_receipt_conflict' })
    await expect(budget.bindNativeRequest({ ...receiptInput, nativeRequestId: 'client:changed' })).rejects.toMatchObject({ code: 'managed_spend_receipt_conflict' })
  })

  it('records actual overage and halts new dispatch while allowing other in-flight receipts to settle', async () => {
    const budget = fixture()
    await budget.createScope(scopeInput)
    await budget.reserve(reserveInput)
    const second = { ...reserveInput, requestId: 'request-2', generationId: 'generation-2' }
    await budget.reserve(second)
    await budget.markDispatched(reserveInput)
    await budget.bindNativeRequest(receiptInput)
    await budget.markDispatched(second)
    await budget.bindNativeRequest({ ...second, nativeRequestId: 'client:native-2' })
    const result = await budget.settleReceipt({ ...receiptInput, actualCostUsd: '5.0000000001' })
    expect(result.scope).toMatchObject({ status: 'halted', spentUsd: '5.0000000001', heldUsd: '0.1000000001', haltReason: 'native_cost_exceeded_reservation' })
    expect(result.reservation.actualCostUsd).toBe('5.0000000001')
    await expect(budget.reserve({ ...reserveInput, requestId: 'request-3', generationId: 'generation-3' })).rejects.toMatchObject({ code: 'managed_spend_halted' })
    const after = await budget.settleReceipt({ ...second, nativeRequestId: 'client:native-2', nativeReceiptId: 2, actualCostUsd: '0' })
    expect(after.scope).toMatchObject({ status: 'halted', spentUsd: '5.0000000001', heldUsd: '0.0000000000' })
  })

  it('rejects a missing scope, a reset under another id, and every mismatched native target component', async () => {
    const budget = fixture()
    await expect(budget.reserve(reserveInput)).rejects.toMatchObject({ code: 'managed_spend_scope_missing' })
    await budget.createScope(scopeInput)
    await expect(budget.createScope({ ...scopeInput, scopeId: 'reset' })).rejects.toMatchObject({ code: 'managed_spend_scope_conflict' })
    for (const patch of [{ instanceId: 'another-instance' }, { environment: 'live' as const }, { origin: 'https://other.test' }, { groupId: 2 }]) {
      await expect(budget.reserve({ ...reserveInput, target: { ...target, ...patch } })).rejects.toMatchObject({ code: 'managed_spend_target_mismatch' })
    }
    expect((await budget.readScope(scopeInput)).heldUsd).toBe('0.0000000000')
  })

  it.each(['-0', '-1', 'NaN', 'Infinity', '1e-10', ' 1', '1 ', '01', '.1', '0.00000000001', '100000000000000000000'])('rejects inexact or noncanonical native amount %s', async upperBoundUsd => {
    const budget = fixture()
    await budget.createScope(scopeInput)
    await expect(budget.reserve({ ...reserveInput, upperBoundUsd })).rejects.toMatchObject({ code: 'managed_spend_amount_invalid' })
    expect((await budget.readScope(scopeInput)).heldUsd).toBe('0.0000000000')
  })

  it('honors the last tenth-decimal unit and leaves failed admission unchanged', async () => {
    const budget = fixture()
    await budget.createScope(scopeInput)
    await budget.reserve({ ...reserveInput, upperBoundUsd: '4.9999999999' })
    await budget.reserve({ ...reserveInput, requestId: 'last', generationId: 'last', upperBoundUsd: '0.0000000001' })
    await expect(budget.reserve({ ...reserveInput, requestId: 'over', generationId: 'over', upperBoundUsd: '0.0000000001' }))
      .rejects.toMatchObject({ code: 'managed_spend_budget_exceeded' })
    expect((await budget.readScope(scopeInput)).heldUsd).toBe('5.0000000000')
  })

  it('cannot use a native receipt for a second request', async () => {
    const budget = fixture()
    await budget.createScope(scopeInput)
    await budget.reserve(reserveInput)
    await budget.markDispatched(reserveInput)
    await budget.bindNativeRequest(receiptInput)
    await budget.settleReceipt(receiptInput)
    const second = { ...reserveInput, requestId: 'request-2', generationId: 'generation-2' }
    await budget.reserve(second)
    await budget.markDispatched(second)
    await budget.bindNativeRequest({ ...second, nativeRequestId: 'client:native-2' })
    await expect(budget.settleReceipt({ ...receiptInput, ...second, nativeRequestId: 'client:native-2' }))
      .rejects.toMatchObject({ code: 'managed_spend_receipt_conflict' })
    expect((await budget.readScope(scopeInput)).spentUsd).toBe('0.0000000001')
  })

  it('halts on a broken per-request upper bound even below cap, and replays never become a dispatch permit', async () => {
    const budget = fixture()
    await budget.createScope(scopeInput)
    await budget.reserve(reserveInput)
    const waiting = { ...reserveInput, requestId: 'waiting', generationId: 'waiting' }
    await budget.reserve(waiting)
    await budget.markDispatched(reserveInput)
    await budget.bindNativeRequest(receiptInput)
    await budget.settleReceipt({ ...receiptInput, actualCostUsd: '0.2' })
    expect((await budget.reserve(reserveInput)).created).toBe(false)
    expect((await budget.markDispatched(reserveInput)).changed).toBe(false)
    await expect(budget.markDispatched(waiting)).rejects.toMatchObject({ code: 'managed_spend_halted' })
    expect((await budget.release(waiting)).scope).toMatchObject({ status: 'halted', spentUsd: '0.2000000000', heldUsd: '0.0000000000' })
    expect((await budget.createScope(scopeInput)).status).toBe('halted')
  })
})
