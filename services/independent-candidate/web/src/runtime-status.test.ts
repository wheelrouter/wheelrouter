import { describe, expect, it, vi } from 'vitest'
import {
  RUNTIME_OBSERVATION_TIMEOUT_MS,
  applyRuntimePayloads,
  createLatestObservationGuard,
  observeCandidateRuntime,
} from './runtime-status'

const safety = {
  ledger_writes: false,
  session_writes: false,
  queue_side_effects: false,
  payment_side_effects: false,
  provider_side_effects: false,
}

describe('independent candidate web runtime status', () => {
  it('keeps the product not ready while presenting exact isolated runtime evidence', () => {
    const snapshot = applyRuntimePayloads({
      '/healthz': { candidate_id: 'wheelrouter-independent', track: 'R', status: 'healthy', safety },
      '/readyz': {
        candidate_id: 'wheelrouter-independent', track: 'R', status: 'not_ready', product_ready: false,
        blockers: ['database_not_probed', 'redis_not_probed'], safety,
      },
      '/version': {
        candidate_id: 'wheelrouter-independent', track: 'R', release: 'r0', revision: 'abc123', built_at: '2026-09-22T00:00:00Z',
      },
    })

    expect(snapshot.candidateId).toBe('wheelrouter-independent')
    expect(snapshot.track).toBe('R')
    expect(snapshot.observations['/readyz'].state).toBe('not_ready')
    expect(snapshot.blockers).toEqual(['database_not_probed', 'redis_not_probed'])
    expect(snapshot).not.toHaveProperty('session')
    expect(snapshot).not.toHaveProperty('ledger')
  })

  it('fails closed when runtime identity or readiness is missing', () => {
    const snapshot = applyRuntimePayloads({ '/healthz': { status: 'healthy' } })
    expect(snapshot.observations['/readyz'].state).toBe('unavailable')
    expect(snapshot.blockers).toEqual(['candidate_identity_unverified'])
  })

  it('rejects a mixed-track payload even when one endpoint has the expected identity', () => {
    const snapshot = applyRuntimePayloads({
      '/healthz': { candidate_id: 'wheelrouter-independent', track: 'R', status: 'healthy' },
      '/readyz': { candidate_id: 'native', track: 'N', status: 'not_ready', product_ready: false, blockers: ['blocked'] },
      '/version': { candidate_id: 'wheelrouter-independent', track: 'R', release: 'r0', revision: 'abc', built_at: 'now' },
    })
    expect(snapshot.blockers).toEqual(['candidate_identity_unverified'])
  })

  it('performs only cache-disabled anonymous GET observations', async () => {
    const fetcher = vi.fn(async (input: string | URL | Request) => ({
      ok: true,
      status: 200,
      json: async () => input.toString().endsWith('/readyz')
        ? { candidate_id: 'wheelrouter-independent', track: 'R', status: 'not_ready', product_ready: false, blockers: ['blocked'] }
        : { candidate_id: 'wheelrouter-independent', track: 'R', status: input.toString().endsWith('/healthz') ? 'healthy' : undefined, release: 'r0', revision: 'abc', built_at: 'now' },
    })) as unknown as typeof fetch

    await observeCandidateRuntime(fetcher)
    expect(fetcher).toHaveBeenCalledTimes(3)
    for (const [, init] of vi.mocked(fetcher).mock.calls) {
      expect(init).toMatchObject({ method: 'GET', cache: 'no-store', credentials: 'omit', redirect: 'error' })
      expect(init?.signal).toBeInstanceOf(AbortSignal)
    }
  })

  it('uses the expected 503 JSON body as fail-closed readiness evidence', async () => {
    const fetcher = vi.fn(async (input: string | URL | Request) => {
      const path = input.toString()
      if (path.endsWith('/readyz')) {
        return {
          ok: false,
          status: 503,
          json: async () => ({
            candidate_id: 'wheelrouter-independent', track: 'R', status: 'not_ready',
            product_ready: false, blockers: ['database_not_probed'], safety,
          }),
        }
      }
      return {
        ok: true,
        status: 200,
        json: async () => path.endsWith('/healthz')
          ? { candidate_id: 'wheelrouter-independent', track: 'R', status: 'healthy', safety }
          : { candidate_id: 'wheelrouter-independent', track: 'R', release: 'r0', revision: 'abc', built_at: 'now' },
      }
    }) as unknown as typeof fetch

    const snapshot = await observeCandidateRuntime(fetcher)
    expect(snapshot.observations['/readyz'].state).toBe('not_ready')
    expect(snapshot.blockers).toEqual(['database_not_probed'])
  })

  it('rejects non-ok JSON from health and version endpoints', async () => {
    const fetcher = vi.fn(async (input: string | URL | Request) => ({
      ok: input.toString().endsWith('/readyz'),
      status: input.toString().endsWith('/readyz') ? 200 : 500,
      json: async () => input.toString().endsWith('/readyz')
        ? { candidate_id: 'wheelrouter-independent', track: 'R', status: 'not_ready', product_ready: false, blockers: ['blocked'] }
        : { candidate_id: 'wheelrouter-independent', track: 'R', status: 'healthy', release: 'r0', revision: 'abc', built_at: 'now' },
    })) as unknown as typeof fetch

    const snapshot = await observeCandidateRuntime(fetcher)
    expect(snapshot.observations['/healthz'].state).toBe('unavailable')
    expect(snapshot.observations['/version'].state).toBe('unavailable')
    expect(snapshot.blockers).toEqual(['candidate_identity_unverified'])
  })

  it('aborts every endpoint after an explicit short timeout', async () => {
    vi.useFakeTimers()
    const seenSignals: AbortSignal[] = []
    const fetcher = vi.fn((_input: string | URL | Request, init?: RequestInit) => {
      const signal = init?.signal
      if (!(signal instanceof AbortSignal)) throw new Error('missing signal')
      seenSignals.push(signal)
      return new Promise<Response>((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      })
    }) as unknown as typeof fetch

    const observation = observeCandidateRuntime(fetcher)
    await vi.advanceTimersByTimeAsync(RUNTIME_OBSERVATION_TIMEOUT_MS)
    const snapshot = await observation

    expect(seenSignals).toHaveLength(3)
    expect(seenSignals.every((signal) => signal.aborted)).toBe(true)
    expect(snapshot.blockers).toEqual(['candidate_identity_unverified'])
    vi.useRealTimers()
  })

  it('lets only the latest refresh generation commit a result', async () => {
    const guard = createLatestObservationGuard()
    const committed: string[] = []
    const first = guard.begin()
    const second = guard.begin()

    if (guard.isCurrent(second)) committed.push('new')
    if (guard.isCurrent(first)) committed.push('stale')

    expect(committed).toEqual(['new'])
    guard.invalidate()
    expect(guard.isCurrent(second)).toBe(false)
  })
})
