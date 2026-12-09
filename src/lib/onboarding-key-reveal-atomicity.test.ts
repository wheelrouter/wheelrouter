import { beforeEach, describe, expect, it, vi } from 'vitest'

const harness = vi.hoisted(() => ({
  createApiKeyForUserWithExecutor: vi.fn(),
  events: [] as Array<string>,
  lockedRow: null as null | Record<string, unknown>,
  readCurrentSession: vi.fn(),
  transactionCommits: 0,
  transactionRollbacks: 0,
  updateResult: Promise.resolve([] as Array<Record<string, unknown>>),
  updateValues: [] as Array<Record<string, unknown>>,
}))

function selectChain(result: () => Array<Record<string, unknown>>) {
  const chain = {
    for: vi.fn((mode: string) => {
      harness.events.push(`lock:${mode}`)
      return chain
    }),
    from: vi.fn(() => chain),
    limit: vi.fn(async () => result()),
    where: vi.fn(() => chain),
  }
  return chain
}

function updateChain() {
  let execution: Promise<Array<Record<string, unknown>>> | undefined
  const execute = () => (execution ??= harness.updateResult)
  const chain = {
    returning: vi.fn(() => execute()),
    set: vi.fn((values: Record<string, unknown>) => {
      harness.updateValues.push(values)
      return chain
    }),
    then: (
      resolve: (value: Array<Record<string, unknown>>) => unknown,
      reject: (reason: unknown) => unknown,
    ) => execute().then(resolve, reject),
    where: vi.fn(() => {
      harness.events.push('onboarding-update')
      return chain
    }),
  }
  return chain
}

const transactionExecutor = {
  select: vi.fn(() => selectChain(() => (harness.lockedRow ? [harness.lockedRow] : []))),
  update: vi.fn(() => updateChain()),
}

const db = {
  select: vi.fn(() =>
    selectChain(() => [
      {
        accountType: null,
        completedAt: null,
        currentStep: 1,
        id: 'onboarding-1',
        onboardingKeyId: null,
        surveySource: null,
        userId: 'user-1',
      },
    ]),
  ),
  transaction: vi.fn(async (callback: (executor: typeof transactionExecutor) => unknown) => {
    harness.events.push('transaction-start')
    try {
      const result = await callback(transactionExecutor)
      harness.transactionCommits += 1
      harness.events.push('transaction-commit')
      return result
    } catch (error) {
      harness.transactionRollbacks += 1
      harness.events.push('transaction-rollback')
      throw error
    }
  }),
}

vi.mock('#/db', () => ({ db }))
vi.mock('#/db/schema', () => ({
  userOnboarding: new Proxy({}, { get: (_target, key) => String(key) }),
}))
vi.mock('#/lib/api-keys.server', () => ({
  createApiKeyForUserWithExecutor: (...args: Array<unknown>) => {
    harness.events.push('key-create')
    return harness.createApiKeyForUserWithExecutor(...args)
  },
}))
vi.mock('#/lib/billing.server', () => ({
  createPaymentMethodSetupSessionForWizard: vi.fn(),
  getBillingStatusForCurrentUser: vi.fn(),
}))
vi.mock('#/lib/personal-onboarding-readiness.server', () => ({
  getPersonalOnboardingReadinessForUser: vi.fn(),
}))
vi.mock('#/lib/session.server', () => ({
  readCurrentSession: harness.readCurrentSession,
}))

const { revealOnboardingKey } = await import('#/lib/onboarding.server')

const createdKey = {
  id: 'key-1',
  keyLast4: 'ture',
  keyPrefix: 'sk-agw_test_',
  plaintextKey: 'sk-agw_test_fixture',
}

beforeEach(() => {
  vi.clearAllMocks()
  harness.events.length = 0
  harness.lockedRow = {
    id: 'onboarding-1',
    onboardingKeyId: null,
    userId: 'user-1',
  }
  harness.transactionCommits = 0
  harness.transactionRollbacks = 0
  harness.updateResult = Promise.resolve([{ id: 'onboarding-1' }])
  harness.updateValues.length = 0
  harness.readCurrentSession.mockResolvedValue({ user: { id: 'user-1' } })
  harness.createApiKeyForUserWithExecutor.mockResolvedValue(createdKey)
})

describe('revealOnboardingKey transaction atomicity', () => {
  it('locks before creation and delegates exactly once with the atomic create audit descriptor', async () => {
    await expect(revealOnboardingKey()).resolves.toEqual({
      keyId: 'key-1',
      keyLast4: 'ture',
      keyPrefix: 'sk-agw_test_',
      plaintextKey: 'sk-agw_test_fixture',
      revealed: true,
    })

    expect(harness.createApiKeyForUserWithExecutor).toHaveBeenCalledWith(
      transactionExecutor,
      'user-1',
      { name: 'Onboarding key' },
      { actorApiKeyId: null },
    )
    expect(harness.createApiKeyForUserWithExecutor).toHaveBeenCalledTimes(1)
    expect(harness.events.indexOf('lock:update')).toBeLessThan(
      harness.events.indexOf('key-create'),
    )
    expect(harness.events.indexOf('key-create')).toBeLessThan(
      harness.events.indexOf('onboarding-update'),
    )
    expect(transactionExecutor.update).toHaveBeenCalledTimes(1)
    expect(harness.updateValues[0]).toMatchObject({ onboardingKeyId: 'key-1' })
    expect(harness.transactionCommits).toBe(1)
  })

  it('does not return plaintext until the onboarding-key update succeeds', async () => {
    let completeUpdate!: (rows: Array<Record<string, unknown>>) => void
    harness.updateResult = new Promise((resolve) => {
      completeUpdate = resolve
    })

    let settled = false
    const reveal = revealOnboardingKey().finally(() => {
      settled = true
    })

    await vi.waitFor(() => {
      expect(harness.createApiKeyForUserWithExecutor).toHaveBeenCalledTimes(1)
      expect(transactionExecutor.update).toHaveBeenCalledTimes(1)
    })
    expect(settled).toBe(false)

    completeUpdate([{ id: 'onboarding-1' }])
    await expect(reveal).resolves.toMatchObject({
      plaintextKey: 'sk-agw_test_fixture',
      revealed: true,
    })
  })

  it('does not create another key after a prior reveal', async () => {
    harness.lockedRow = {
      id: 'onboarding-1',
      onboardingKeyId: 'key-existing',
      userId: 'user-1',
    }

    await expect(revealOnboardingKey()).resolves.toEqual({
      keyId: 'key-existing',
      revealed: false,
    })
    expect(harness.createApiKeyForUserWithExecutor).not.toHaveBeenCalled()
    expect(transactionExecutor.update).not.toHaveBeenCalled()
    expect(harness.transactionCommits).toBe(1)
  })

  it('rolls back the outer transaction and returns no plaintext when atomic create or audit fails', async () => {
    const createAuditError = new Error('atomic create audit failed')
    const onFulfilled = vi.fn()
    harness.createApiKeyForUserWithExecutor.mockRejectedValueOnce(createAuditError)

    await revealOnboardingKey().then(onFulfilled, (error) => {
      expect(error).toBe(createAuditError)
    })

    expect(onFulfilled).not.toHaveBeenCalled()
    expect(harness.createApiKeyForUserWithExecutor).toHaveBeenCalledTimes(1)
    expect(harness.createApiKeyForUserWithExecutor).toHaveBeenCalledWith(
      transactionExecutor,
      'user-1',
      { name: 'Onboarding key' },
      { actorApiKeyId: null },
    )
    expect(transactionExecutor.update).not.toHaveBeenCalled()
    expect(harness.transactionCommits).toBe(0)
    expect(harness.transactionRollbacks).toBe(1)
  })

  it('propagates an onboarding update failure so the transaction returns no reveal', async () => {
    const updateError = new Error('onboarding update failed')
    harness.updateResult = Promise.reject(updateError)

    await expect(revealOnboardingKey()).rejects.toBe(updateError)
    expect(harness.transactionCommits).toBe(0)
    expect(harness.transactionRollbacks).toBe(1)
  })

  it('rejects a zero-row onboarding update so the transaction returns no reveal', async () => {
    harness.updateResult = Promise.resolve([])

    await expect(revealOnboardingKey()).rejects.toBeDefined()
    expect(harness.transactionCommits).toBe(0)
    expect(harness.transactionRollbacks).toBe(1)
  })
})
