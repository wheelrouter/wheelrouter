import { and, eq } from 'drizzle-orm'
import { db, type Database } from '#/db'
import { managedSpendReservation, managedSpendScope } from '#/db/schema'

export type ManagedSpendTarget = Readonly<{
  instanceId: string
  environment: 'test' | 'live'
  origin: string
  groupId: number
}>
export type ManagedSpendScope = ManagedSpendTarget & {
  scopeId: string
  capUsd: string
  heldUsd: string
  spentUsd: string
  status: 'active' | 'halted'
  haltReason: string | null
  createdAt: Date
  updatedAt: Date
}
export type ManagedSpendReservation = {
  scopeId: string
  requestId: string
  generationId: string
  apiKeyId: string
  userId: string
  nativeUserId: number
  nativeKeyId: number
  modelId: string
  priceEvidenceRef: string
  priceEvidenceSha256: string
  upperBoundUsd: string
  actualCostUsd: string | null
  nativeRequestId: string | null
  nativeReceiptId: number | null
  state: 'reserved' | 'dispatched' | 'pending' | 'released' | 'settled'
  createdAt: Date
  dispatchedAt: Date | null
  closedAt: Date | null
}
export type ManagedSpendTransaction = {
  lockScope(scopeId: string): Promise<ManagedSpendScope | null>
  insertScope(scope: ManagedSpendScope): Promise<boolean>
  saveScope(scope: ManagedSpendScope): Promise<void>
  readReservation(scopeId: string, requestId: string): Promise<ManagedSpendReservation | null>
  findReceipt(scopeId: string, receiptId: number): Promise<ManagedSpendReservation | null>
  insertReservation(reservation: ManagedSpendReservation): Promise<void>
  saveReservation(reservation: ManagedSpendReservation): Promise<void>
}
export type ManagedSpendStore = {
  transaction<T>(work: (transaction: ManagedSpendTransaction) => Promise<T>): Promise<T>
}
type ScopeInput = { scopeId: string; target: ManagedSpendTarget }
type RequestInput = ScopeInput & { requestId: string }
type ReceiptInput = RequestInput & {
  nativeRequestId: string
  nativeReceiptId: number
  nativeUserId: number
  nativeKeyId: number
  actualCostUsd: string
}
type ReserveInput = ScopeInput & Pick<ManagedSpendReservation,
  'requestId' | 'generationId' | 'apiKeyId' | 'userId' | 'nativeUserId' | 'nativeKeyId' |
  'modelId' | 'priceEvidenceRef' | 'priceEvidenceSha256' | 'upperBoundUsd'>

export class ManagedSpendBudgetError extends Error {
  constructor(readonly code: string) {
    super(code)
    this.name = 'ManagedSpendBudgetError'
  }
}
const ZERO = '0.0000000000'
const SCALE = 10_000_000_000n

// Native cost evidence already uses ten decimals. Aggregate counters use a
// wider numeric(30,10) range so a real overage is not truncated to the cap.
function units(value: string): bigint {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]{0,19})(\.[0-9]{1,10})?$/.test(value)) {
    throw new ManagedSpendBudgetError('managed_spend_amount_invalid')
  }
  const [whole, fraction = ''] = value.split('.')
  return BigInt(whole) * SCALE + BigInt(fraction.padEnd(10, '0'))
}
function usd(value: bigint): string {
  if (value < 0n || value >= 1_000_000_000_000_000_000_000_000_000_000n) {
    throw new ManagedSpendBudgetError('managed_spend_amount_invalid')
  }
  return `${value / SCALE}.${(value % SCALE).toString().padStart(10, '0')}`
}
function identity(value: string) {
  if (typeof value !== 'string' || !value.trim() || value !== value.trim() || value.length > 256 || /[\x00-\x1f\x7f]/.test(value)) {
    throw new ManagedSpendBudgetError('managed_spend_identity_invalid')
  }
}
function validateScope(input: ScopeInput) {
  identity(input.scopeId)
  identity(input.target.instanceId)
  const { environment, origin, groupId } = input.target
  let url: URL
  try { url = new URL(origin) } catch { throw new ManagedSpendBudgetError('managed_spend_target_invalid') }
  if (!['test', 'live'].includes(environment) || !Number.isSafeInteger(groupId) || groupId < 1 ||
      url.origin !== origin || url.username || url.password ||
      !(url.protocol === 'https:' || (url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)))) {
    throw new ManagedSpendBudgetError('managed_spend_target_invalid')
  }
}
async function lockedScope(tx: ManagedSpendTransaction, input: ScopeInput) {
  validateScope(input)
  const scope = await tx.lockScope(input.scopeId)
  if (!scope) throw new ManagedSpendBudgetError('managed_spend_scope_missing')
  if (scope.instanceId !== input.target.instanceId || scope.environment !== input.target.environment ||
      scope.origin !== input.target.origin || scope.groupId !== input.target.groupId) {
    throw new ManagedSpendBudgetError('managed_spend_target_mismatch')
  }
  return scope
}
function sameReservation(existing: ManagedSpendReservation, input: ReserveInput) {
  return existing.generationId === input.generationId && existing.apiKeyId === input.apiKeyId &&
    existing.userId === input.userId && existing.nativeUserId === input.nativeUserId &&
    existing.nativeKeyId === input.nativeKeyId && existing.modelId === input.modelId &&
    existing.priceEvidenceRef === input.priceEvidenceRef && existing.priceEvidenceSha256 === input.priceEvidenceSha256 &&
    existing.upperBoundUsd === usd(units(input.upperBoundUsd))
}

/** An explicit accounting service only. No environment auto-enable, wallet
 * debit, provider request, timer, or automatic scope provisioning. */
export function createManagedSpendBudgetWithStore(store: ManagedSpendStore) {
  async function changeRequest<T>(input: RequestInput, change: (tx: ManagedSpendTransaction, scope: ManagedSpendScope, reservation: ManagedSpendReservation) => Promise<T>) {
    identity(input.requestId)
    return store.transaction(async tx => {
      const scope = await lockedScope(tx, input)
      const reservation = await tx.readReservation(input.scopeId, input.requestId)
      if (!reservation) throw new ManagedSpendBudgetError('managed_spend_reservation_missing')
      return change(tx, scope, reservation)
    })
  }
  return {
    async createScope(input: ScopeInput & { capUsd: string }) {
      validateScope(input)
      const capUsd = usd(units(input.capUsd))
      if (units(capUsd) === 0n) throw new ManagedSpendBudgetError('managed_spend_amount_invalid')
      return store.transaction(async tx => {
        const now = new Date()
        await tx.insertScope({ ...input.target, scopeId: input.scopeId, capUsd, heldUsd: ZERO, spentUsd: ZERO,
          status: 'active', haltReason: null, createdAt: now, updatedAt: now })
        const scope = await tx.lockScope(input.scopeId)
        if (!scope || scope.capUsd !== capUsd || scope.instanceId !== input.target.instanceId ||
            scope.environment !== input.target.environment || scope.origin !== input.target.origin || scope.groupId !== input.target.groupId) {
          throw new ManagedSpendBudgetError('managed_spend_scope_conflict')
        }
        return scope
      })
    },
    async readScope(input: ScopeInput) {
      return store.transaction(tx => lockedScope(tx, input))
    },
    async bindNativeRequest(input: RequestInput & { nativeRequestId: string }) {
      if (typeof input.nativeRequestId !== 'string' || !/^client:[a-zA-Z0-9._:-]{1,128}$/.test(input.nativeRequestId)) {
        throw new ManagedSpendBudgetError('managed_spend_receipt_conflict')
      }
      return changeRequest(input, async (tx, scope, reservation) => {
        if (!reservation.dispatchedAt || (reservation.nativeRequestId !== null && reservation.nativeRequestId !== input.nativeRequestId)) {
          throw new ManagedSpendBudgetError('managed_spend_receipt_conflict')
        }
        if (reservation.nativeRequestId === input.nativeRequestId) return { changed: false, scope, reservation }
        const next = { ...reservation, nativeRequestId: input.nativeRequestId }
        await tx.saveReservation(next)
        return { changed: true, scope, reservation: next }
      })
    },
    // Caller must obtain a trusted native receipt through the existing native
    // lookup/verification boundary. This service does not authenticate raw HTTP
    // payloads or infer a zero charge from a missing/failed provider response.
    async settleReceipt(input: ReceiptInput) {
      const actualCostUsd = usd(units(input.actualCostUsd))
      if (!Number.isSafeInteger(input.nativeReceiptId) || input.nativeReceiptId < 1) {
        throw new ManagedSpendBudgetError('managed_spend_receipt_conflict')
      }
      return changeRequest(input, async (tx, scope, reservation) => {
        if (!reservation.dispatchedAt || !reservation.nativeRequestId || reservation.nativeRequestId !== input.nativeRequestId ||
            reservation.nativeUserId !== input.nativeUserId || reservation.nativeKeyId !== input.nativeKeyId) {
          throw new ManagedSpendBudgetError('managed_spend_receipt_conflict')
        }
        if (reservation.state === 'settled') {
          if (reservation.nativeReceiptId !== input.nativeReceiptId || reservation.actualCostUsd !== actualCostUsd) {
            throw new ManagedSpendBudgetError('managed_spend_receipt_conflict')
          }
          return { changed: false, scope, reservation }
        }
        const receiptOwner = await tx.findReceipt(input.scopeId, input.nativeReceiptId)
        if (receiptOwner) throw new ManagedSpendBudgetError('managed_spend_receipt_conflict')
        const next: ManagedSpendReservation = { ...reservation, actualCostUsd, nativeReceiptId: input.nativeReceiptId,
          state: 'settled', closedAt: new Date() }
        const exceeded = units(actualCostUsd) > units(reservation.upperBoundUsd)
        const nextScope: ManagedSpendScope = { ...scope, heldUsd: usd(units(scope.heldUsd) - units(reservation.upperBoundUsd)),
          spentUsd: usd(units(scope.spentUsd) + units(actualCostUsd)), updatedAt: new Date(),
          status: exceeded ? 'halted' : scope.status,
          haltReason: scope.haltReason ?? (exceeded ? 'native_cost_exceeded_reservation' : null) }
        await tx.saveReservation(next)
        await tx.saveScope(nextScope)
        return { changed: true, scope: nextScope, reservation: next }
      })
    },
    async markDispatched(input: RequestInput) {
      return changeRequest(input, async (tx, scope, reservation) => {
        if (reservation.state === 'released') throw new ManagedSpendBudgetError('managed_spend_state_conflict')
        // A replay is not another dispatch permit. A future adapter must issue
        // fetch only after its own changed:true transition commits.
        if (reservation.dispatchedAt) return { changed: false, scope, reservation }
        if (scope.status !== 'active') throw new ManagedSpendBudgetError('managed_spend_halted')
        const next: ManagedSpendReservation = { ...reservation, state: 'dispatched', dispatchedAt: new Date() }
        await tx.saveReservation(next)
        return { changed: true, scope, reservation: next }
      })
    },
    async markPending(input: RequestInput) {
      return changeRequest(input, async (tx, scope, reservation) => {
        if (!reservation.dispatchedAt) throw new ManagedSpendBudgetError('managed_spend_state_conflict')
        if (reservation.state === 'pending' || reservation.state === 'settled') return { changed: false, scope, reservation }
        const next: ManagedSpendReservation = { ...reservation, state: 'pending' }
        await tx.saveReservation(next)
        return { changed: true, scope, reservation: next }
      })
    },
    async release(input: RequestInput) {
      return changeRequest(input, async (tx, scope, reservation) => {
        if (reservation.dispatchedAt || reservation.nativeReceiptId !== null || reservation.nativeRequestId !== null) {
          throw new ManagedSpendBudgetError('managed_spend_state_conflict')
        }
        if (reservation.state === 'released') return { changed: false, scope, reservation }
        if (reservation.state !== 'reserved') throw new ManagedSpendBudgetError('managed_spend_state_conflict')
        const next: ManagedSpendReservation = { ...reservation, state: 'released', closedAt: new Date() }
        const nextScope = { ...scope, heldUsd: usd(units(scope.heldUsd) - units(reservation.upperBoundUsd)), updatedAt: new Date() }
        await tx.saveReservation(next)
        await tx.saveScope(nextScope)
        return { changed: true, scope: nextScope, reservation: next }
      })
    },
    async reserve(input: ReserveInput) {
      validateScope(input)
      for (const value of [input.requestId, input.generationId, input.apiKeyId, input.userId, input.modelId, input.priceEvidenceRef]) identity(value)
      if (!Number.isSafeInteger(input.nativeUserId) || input.nativeUserId < 1 ||
          !Number.isSafeInteger(input.nativeKeyId) || input.nativeKeyId < 1 || !/^[a-f0-9]{64}$/.test(input.priceEvidenceSha256)) {
        throw new ManagedSpendBudgetError('managed_spend_identity_invalid')
      }
      const upperBoundUsd = usd(units(input.upperBoundUsd))
      if (units(upperBoundUsd) === 0n) throw new ManagedSpendBudgetError('managed_spend_amount_invalid')
      return store.transaction(async tx => {
        const scope = await lockedScope(tx, input)
        const existing = await tx.readReservation(input.scopeId, input.requestId)
        if (existing) {
          if (!sameReservation(existing, input)) throw new ManagedSpendBudgetError('managed_spend_reservation_conflict')
          return { created: false, scope, reservation: existing }
        }
        if (scope.status !== 'active') throw new ManagedSpendBudgetError('managed_spend_halted')
        const nextHeld = units(scope.heldUsd) + units(upperBoundUsd)
        if (units(scope.spentUsd) + nextHeld > units(scope.capUsd)) throw new ManagedSpendBudgetError('managed_spend_budget_exceeded')
        const { target: _target, ...request } = input
        const reservation: ManagedSpendReservation = { ...request, upperBoundUsd, actualCostUsd: null, nativeRequestId: null,
          nativeReceiptId: null, state: 'reserved', createdAt: new Date(), dispatchedAt: null, closedAt: null }
        await tx.insertReservation(reservation)
        const nextScope = { ...scope, heldUsd: usd(nextHeld), updatedAt: new Date() }
        await tx.saveScope(nextScope)
        return { created: true, scope: nextScope, reservation }
      })
    },
  }
}


/** Scope row first on every path: two independent app processes must observe
 * one committed total before admitting or releasing any reservation. */
export function createManagedSpendBudget(database: Pick<Database, 'transaction'> = db) {
  return createManagedSpendBudgetWithStore({
    transaction: work => database.transaction(async tx => work({
      async lockScope(scopeId) {
        const [row] = await tx.select().from(managedSpendScope)
          .where(eq(managedSpendScope.scopeId, scopeId)).for('update').limit(1)
        return row ?? null
      },
      async insertScope(scope) {
        const rows = await tx.insert(managedSpendScope).values(scope).onConflictDoNothing()
          .returning({ id: managedSpendScope.scopeId })
        return rows.length === 1
      },
      async saveScope(scope) {
        await tx.update(managedSpendScope).set({ heldUsd: scope.heldUsd, spentUsd: scope.spentUsd,
          status: scope.status, haltReason: scope.haltReason, updatedAt: scope.updatedAt })
          .where(eq(managedSpendScope.scopeId, scope.scopeId))
      },
      async readReservation(scopeId, requestId) {
        const [row] = await tx.select().from(managedSpendReservation).where(and(
          eq(managedSpendReservation.scopeId, scopeId), eq(managedSpendReservation.requestId, requestId),
        )).limit(1)
        return row ?? null
      },
      async findReceipt(scopeId, receiptId) {
        const [row] = await tx.select().from(managedSpendReservation).where(and(
          eq(managedSpendReservation.scopeId, scopeId), eq(managedSpendReservation.nativeReceiptId, receiptId),
        )).limit(1)
        return row ?? null
      },
      async insertReservation(reservation) {
        await tx.insert(managedSpendReservation).values(reservation)
      },
      async saveReservation(reservation) {
        await tx.update(managedSpendReservation).set({
          actualCostUsd: reservation.actualCostUsd, nativeRequestId: reservation.nativeRequestId,
          nativeReceiptId: reservation.nativeReceiptId, state: reservation.state,
          dispatchedAt: reservation.dispatchedAt, closedAt: reservation.closedAt,
        }).where(and(eq(managedSpendReservation.scopeId, reservation.scopeId), eq(managedSpendReservation.requestId, reservation.requestId)))
      },
    })),
  })
}
