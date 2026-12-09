import { beforeEach, describe, expect, it, vi } from 'vitest'

const boundary = vi.hoisted(() => ({ globalTransaction: vi.fn() }))
vi.mock('#/db', () => ({ db: { transaction: boundary.globalTransaction } }))

import { markApiKeyTokenReservationDispatched, reserveApiKeyTokens } from './api-key-token-limit.server'

const input = {
  apiKeyId: 'key-1', requestId: 'request-1', estimatedTokens: 10,
  includeByokUsageInLimits: false, isByok: false,
}

beforeEach(() => { boundary.globalTransaction.mockReset() })

describe('token reservation transaction executor', () => {
  it('keeps reservation work in the caller transaction instead of opening a global transaction', async () => {
    const callerFailure = new Error('caller transaction unavailable')
    const transaction = vi.fn().mockRejectedValue(callerFailure)
    boundary.globalTransaction.mockRejectedValue(new Error('wrong global connection'))
    await expect(reserveApiKeyTokens(input, { transaction })).rejects.toBe(callerFailure)
    expect(transaction).toHaveBeenCalledOnce()
    expect(boundary.globalTransaction).not.toHaveBeenCalled()
  })

  it('keeps the dispatched marker in the caller transaction', async () => {
    const callerFailure = new Error('caller transaction unavailable')
    const transaction = vi.fn().mockRejectedValue(callerFailure)
    boundary.globalTransaction.mockRejectedValue(new Error('wrong global connection'))
    await expect(markApiKeyTokenReservationDispatched(input, { transaction })).rejects.toBe(callerFailure)
    expect(transaction).toHaveBeenCalledOnce()
    expect(boundary.globalTransaction).not.toHaveBeenCalled()
  })

  it('retains the default global executor when no caller transaction is supplied', async () => {
    const failure = new Error('default executor')
    boundary.globalTransaction.mockRejectedValue(failure)
    await expect(reserveApiKeyTokens(input)).rejects.toBe(failure)
    await expect(markApiKeyTokenReservationDispatched(input)).rejects.toBe(failure)
    expect(boundary.globalTransaction).toHaveBeenCalledTimes(2)
  })
})
