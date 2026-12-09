export const CANDIDATE_ID = 'wheelrouter-independent'
export const CANDIDATE_TRACK = 'R'

const endpointPaths = ['/healthz', '/readyz', '/version'] as const
export type EndpointPath = (typeof endpointPaths)[number]

export const RUNTIME_OBSERVATION_TIMEOUT_MS = 2_500

export type EndpointObservation = {
  path: EndpointPath
  state: 'loading' | 'healthy' | 'not_ready' | 'unavailable'
  detail: string
}

export type CandidateSnapshot = {
  candidateId: string
  track: string
  release: string
  revision: string
  builtAt: string
  observations: Record<EndpointPath, EndpointObservation>
  blockers: string[]
}

type JsonObject = Record<string, unknown>

export type RuntimeObservationOptions = {
  signal?: AbortSignal
  timeoutMs?: number
}

export type LatestObservationGuard = {
  begin: () => number
  isCurrent: (requestId: number) => boolean
  invalidate: () => void
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function stringValue(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value : fallback
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && item.length > 0)
    : []
}

export function initialCandidateSnapshot(): CandidateSnapshot {
  return {
    candidateId: CANDIDATE_ID,
    track: CANDIDATE_TRACK,
    release: 'unobserved',
    revision: 'unobserved',
    builtAt: 'unobserved',
    observations: Object.fromEntries(
      endpointPaths.map((path) => [
        path,
        { path, state: 'loading', detail: 'Waiting for a read-only runtime observation.' },
      ]),
    ) as CandidateSnapshot['observations'],
    blockers: ['runtime_observation_pending'],
  }
}

export function createLatestObservationGuard(): LatestObservationGuard {
  let currentRequestId = 0
  return {
    begin() {
      currentRequestId += 1
      return currentRequestId
    },
    isCurrent(requestId) {
      return requestId === currentRequestId
    },
    invalidate() {
      currentRequestId += 1
    },
  }
}

export function applyRuntimePayloads(
  payloads: Partial<Record<EndpointPath, unknown>>,
): CandidateSnapshot {
  const snapshot = initialCandidateSnapshot()
  const health = isObject(payloads['/healthz']) ? payloads['/healthz'] : undefined
  const readiness = isObject(payloads['/readyz']) ? payloads['/readyz'] : undefined
  const version = isObject(payloads['/version']) ? payloads['/version'] : undefined

  const healthValid = health?.status === 'healthy'
  snapshot.observations['/healthz'] = healthValid
    ? { path: '/healthz', state: 'healthy', detail: 'Process is healthy.' }
    : { path: '/healthz', state: 'unavailable', detail: 'Health response is unavailable or invalid.' }

  const blockers = stringArray(readiness?.blockers)
  const explicitlyNotReady = readiness?.status === 'not_ready' && readiness?.product_ready === false
  snapshot.observations['/readyz'] = explicitlyNotReady
    ? { path: '/readyz', state: 'not_ready', detail: `${blockers.length} blocker(s) remain.` }
    : { path: '/readyz', state: 'unavailable', detail: 'Readiness response is unavailable or invalid.' }

  const versionValid = Boolean(
    version && typeof version.release === 'string' && version.release &&
    typeof version.revision === 'string' && version.revision &&
    typeof version.built_at === 'string' && version.built_at,
  )
  if (version && versionValid) {
    snapshot.release = stringValue(version.release, 'unobserved')
    snapshot.revision = stringValue(version.revision, 'unobserved')
    snapshot.builtAt = stringValue(version.built_at, 'unobserved')
    snapshot.observations['/version'] = {
      path: '/version',
      state: 'healthy',
      detail: 'Immutable build metadata observed.',
    }
  } else {
    snapshot.observations['/version'] = {
      path: '/version',
      state: 'unavailable',
      detail: 'Version response is unavailable or invalid.',
    }
  }

  const identityVerified = [health, readiness, version].every(
    (payload) => payload?.candidate_id === CANDIDATE_ID && payload?.track === CANDIDATE_TRACK,
  )
  if (!identityVerified) {
    snapshot.blockers = ['candidate_identity_unverified']
    return snapshot
  }

  snapshot.blockers = healthValid && versionValid && explicitlyNotReady && blockers.length > 0
    ? blockers
    : ['readiness_not_verified']
  return snapshot
}

export async function observeCandidateRuntime(
  fetcher: typeof fetch = fetch,
  options: RuntimeObservationOptions = {},
): Promise<CandidateSnapshot> {
  const timeoutMs = options.timeoutMs ?? RUNTIME_OBSERVATION_TIMEOUT_MS
  const entries = await Promise.all(endpointPaths.map(async (path) => {
    const controller = new AbortController()
    const abortFromParent = () => controller.abort(options.signal?.reason)
    if (options.signal?.aborted) abortFromParent()
    else options.signal?.addEventListener('abort', abortFromParent, { once: true })
    const timeout = setTimeout(() => controller.abort(new Error('runtime_observation_timeout')), timeoutMs)

    try {
      const response = await fetcher(path, {
        method: 'GET',
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        signal: controller.signal,
      })
      const usableResponse = response.ok || (path === '/readyz' && response.status === 503)
      if (!usableResponse) return [path, undefined] as const
      return [path, await response.json()] as const
    } catch {
      return [path, undefined] as const
    } finally {
      clearTimeout(timeout)
      options.signal?.removeEventListener('abort', abortFromParent)
    }
  }))
  return applyRuntimePayloads(Object.fromEntries(entries))
}
