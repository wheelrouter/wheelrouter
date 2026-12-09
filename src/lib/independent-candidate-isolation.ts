export const INDEPENDENT_CANDIDATE_ID = 'wheelrouter-independent' as const
export const INDEPENDENT_CANDIDATE_TRACK = 'R' as const

export const RESERVED_TRACK_PORTS = [3000, 8088, 8091] as const

const RESERVED_TRACK_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:8088',
  'http://127.0.0.1:8088',
  'http://localhost:8091',
  'http://127.0.0.1:8091',
] as const

export type IndependentCandidateIsolationEnvironment = Partial<{
  INDEPENDENT_CANDIDATE_ID: string
  INDEPENDENT_CANDIDATE_TRACK: string
  INDEPENDENT_CANDIDATE_DATABASE_URL: string
  INDEPENDENT_CANDIDATE_REDIS_URL: string
  INDEPENDENT_CANDIDATE_STORAGE_NAMESPACE: string
  INDEPENDENT_CANDIDATE_COOKIE_NAME: string
  INDEPENDENT_CANDIDATE_SESSION_SECRET: string
  INDEPENDENT_CANDIDATE_PORT: string
  INDEPENDENT_CANDIDATE_ORIGIN: string
  INDEPENDENT_CANDIDATE_PAYMENT_WEBHOOK_NAMESPACE: string
  INDEPENDENT_CANDIDATE_PAYMENT_IDEMPOTENCY_NAMESPACE: string
  INDEPENDENT_CANDIDATE_PROVIDER_SIDE_EFFECT_NAMESPACE: string
}>

export type KnownIsolationResources = Partial<{
  databaseUrls: readonly string[]
  redisUrls: readonly string[]
  storageNamespaces: readonly string[]
  cookieNames: readonly string[]
  sessionSecrets: readonly string[]
  origins: readonly string[]
  paymentWebhookNamespaces: readonly string[]
  paymentIdempotencyNamespaces: readonly string[]
  providerSideEffectNamespaces: readonly string[]
}>

export type IndependentCandidateIsolationConfig = {
  candidateId: typeof INDEPENDENT_CANDIDATE_ID
  track: typeof INDEPENDENT_CANDIDATE_TRACK
  databaseUrl: string
  redisUrl: string
  storageNamespace: string
  cookieName: string
  sessionSecret: string
  port: number
  origin: string
  paymentWebhookNamespace: string
  paymentIdempotencyNamespace: string
  providerSideEffectNamespace: string
}

export type IndependentCandidateIsolationResult =
  | { ready: true; config: IndependentCandidateIsolationConfig; blockers: [] }
  | { ready: false; config: null; blockers: string[] }

type RequiredStringField = {
  env: keyof IndependentCandidateIsolationEnvironment
  config: Exclude<keyof IndependentCandidateIsolationConfig, 'port'>
}

const REQUIRED_STRINGS: readonly RequiredStringField[] = [
  { env: 'INDEPENDENT_CANDIDATE_ID', config: 'candidateId' },
  { env: 'INDEPENDENT_CANDIDATE_TRACK', config: 'track' },
  { env: 'INDEPENDENT_CANDIDATE_DATABASE_URL', config: 'databaseUrl' },
  { env: 'INDEPENDENT_CANDIDATE_REDIS_URL', config: 'redisUrl' },
  { env: 'INDEPENDENT_CANDIDATE_STORAGE_NAMESPACE', config: 'storageNamespace' },
  { env: 'INDEPENDENT_CANDIDATE_COOKIE_NAME', config: 'cookieName' },
  { env: 'INDEPENDENT_CANDIDATE_SESSION_SECRET', config: 'sessionSecret' },
  { env: 'INDEPENDENT_CANDIDATE_ORIGIN', config: 'origin' },
  { env: 'INDEPENDENT_CANDIDATE_PAYMENT_WEBHOOK_NAMESPACE', config: 'paymentWebhookNamespace' },
  { env: 'INDEPENDENT_CANDIDATE_PAYMENT_IDEMPOTENCY_NAMESPACE', config: 'paymentIdempotencyNamespace' },
  { env: 'INDEPENDENT_CANDIDATE_PROVIDER_SIDE_EFFECT_NAMESPACE', config: 'providerSideEffectNamespace' },
]

function normalizedIdentifier(value: string): string {
  return value.trim().toLowerCase()
}

function normalizedUrl(value: string, kind: 'database' | 'redis' | 'origin'): string | null {
  try {
    const url = new URL(value)
    if (url.username || url.password) {
      if (kind === 'origin') return null
      url.username = ''
      url.password = ''
    }
    url.hash = ''
    if (kind === 'origin') {
      if (!['http:', 'https:'].includes(url.protocol) || url.pathname !== '/' || url.search) return null
      return url.origin.toLowerCase()
    }
    if (kind === 'database' && !['postgres:', 'postgresql:'].includes(url.protocol)) return null
    if (kind === 'redis' && !['redis:', 'rediss:'].includes(url.protocol)) return null
    // Credentials and transport options do not create a different backing
    // service. Isolation is decided by protocol, endpoint and logical DB.
    return `${url.protocol.toLowerCase()}//${url.host.toLowerCase()}${url.pathname}`
  } catch {
    return null
  }
}

function conflictsWith(value: string, known: readonly string[] | undefined, normalize: (value: string) => string | null) {
  const candidate = normalize(value)
  return candidate !== null && (known ?? []).some((item) => normalize(item) === candidate)
}

function isSafeNamespace(value: string) {
  return /^[a-z][a-z0-9]*(?:[._:-][a-z0-9]+)+$/i.test(value)
}

/**
 * Parses only caller-supplied configuration. It never reads process.env or any
 * external service, so a readiness result cannot itself create R-track state.
 */
export function validateIndependentCandidateIsolation(
  environment: IndependentCandidateIsolationEnvironment = {},
  known: KnownIsolationResources = {},
): IndependentCandidateIsolationResult {
  const blockers: string[] = []
  const values: Record<string, string> = {}

  for (const field of REQUIRED_STRINGS) {
    const value = environment[field.env]?.trim() ?? ''
    if (!value) blockers.push(`missing:${field.env}`)
    values[field.config] = value
  }

  const rawPort = environment.INDEPENDENT_CANDIDATE_PORT?.trim() ?? ''
  if (!rawPort) blockers.push('missing:INDEPENDENT_CANDIDATE_PORT')
  const port = /^\d+$/.test(rawPort) ? Number(rawPort) : Number.NaN
  if (rawPort && (!Number.isSafeInteger(port) || port < 1 || port > 65_535)) {
    blockers.push('invalid:INDEPENDENT_CANDIDATE_PORT')
  } else if (RESERVED_TRACK_PORTS.includes(port as (typeof RESERVED_TRACK_PORTS)[number])) {
    blockers.push('conflict:INDEPENDENT_CANDIDATE_PORT')
  }

  if (values.candidateId && values.candidateId !== INDEPENDENT_CANDIDATE_ID) {
    blockers.push('invalid:INDEPENDENT_CANDIDATE_ID')
  }
  if (values.track && values.track !== INDEPENDENT_CANDIDATE_TRACK) {
    blockers.push('invalid:INDEPENDENT_CANDIDATE_TRACK')
  }

  const databaseIdentity = values.databaseUrl ? normalizedUrl(values.databaseUrl, 'database') : null
  if (values.databaseUrl && !databaseIdentity) blockers.push('invalid:INDEPENDENT_CANDIDATE_DATABASE_URL')
  if (conflictsWith(values.databaseUrl, known.databaseUrls, (value) => normalizedUrl(value, 'database'))) {
    blockers.push('conflict:INDEPENDENT_CANDIDATE_DATABASE_URL')
  }

  const redisIdentity = values.redisUrl ? normalizedUrl(values.redisUrl, 'redis') : null
  if (values.redisUrl && !redisIdentity) blockers.push('invalid:INDEPENDENT_CANDIDATE_REDIS_URL')
  if (conflictsWith(values.redisUrl, known.redisUrls, (value) => normalizedUrl(value, 'redis'))) {
    blockers.push('conflict:INDEPENDENT_CANDIDATE_REDIS_URL')
  }

  const namespaceChecks: Array<{
    key: keyof IndependentCandidateIsolationConfig
    env: string
    known: readonly string[] | undefined
  }> = [
    { key: 'storageNamespace', env: 'INDEPENDENT_CANDIDATE_STORAGE_NAMESPACE', known: known.storageNamespaces },
    { key: 'paymentWebhookNamespace', env: 'INDEPENDENT_CANDIDATE_PAYMENT_WEBHOOK_NAMESPACE', known: known.paymentWebhookNamespaces },
    { key: 'paymentIdempotencyNamespace', env: 'INDEPENDENT_CANDIDATE_PAYMENT_IDEMPOTENCY_NAMESPACE', known: known.paymentIdempotencyNamespaces },
    { key: 'providerSideEffectNamespace', env: 'INDEPENDENT_CANDIDATE_PROVIDER_SIDE_EFFECT_NAMESPACE', known: known.providerSideEffectNamespaces },
  ]
  for (const check of namespaceChecks) {
    const value = values[check.key]
    if (value && !isSafeNamespace(value)) blockers.push(`invalid:${check.env}`)
    if (value && conflictsWith(value, check.known, normalizedIdentifier)) blockers.push(`conflict:${check.env}`)
  }
  const candidateNamespaces = namespaceChecks
    .map((check) => normalizedIdentifier(values[check.key]))
    .filter(Boolean)
  if (new Set(candidateNamespaces).size !== candidateNamespaces.length) {
    blockers.push('conflict:INDEPENDENT_CANDIDATE_NAMESPACES')
  }

  if (values.cookieName && !/^(?:__Host-)?[A-Za-z0-9][A-Za-z0-9._-]{2,127}$/.test(values.cookieName)) {
    blockers.push('invalid:INDEPENDENT_CANDIDATE_COOKIE_NAME')
  }
  if (values.cookieName && conflictsWith(values.cookieName, known.cookieNames, normalizedIdentifier)) {
    blockers.push('conflict:INDEPENDENT_CANDIDATE_COOKIE_NAME')
  }
  if (values.sessionSecret && values.sessionSecret.length < 32) {
    blockers.push('invalid:INDEPENDENT_CANDIDATE_SESSION_SECRET')
  }
  if (values.sessionSecret && (known.sessionSecrets ?? []).includes(values.sessionSecret)) {
    blockers.push('conflict:INDEPENDENT_CANDIDATE_SESSION_SECRET')
  }

  const origin = values.origin ? normalizedUrl(values.origin, 'origin') : null
  if (values.origin && !origin) blockers.push('invalid:INDEPENDENT_CANDIDATE_ORIGIN')
  const knownOrigins = [...RESERVED_TRACK_ORIGINS, ...(known.origins ?? [])]
  if (values.origin && conflictsWith(values.origin, knownOrigins, (value) => normalizedUrl(value, 'origin'))) {
    blockers.push('conflict:INDEPENDENT_CANDIDATE_ORIGIN')
  }
  if (origin && Number(new URL(origin).port || (origin.startsWith('https:') ? 443 : 80)) !== port) {
    blockers.push('mismatch:INDEPENDENT_CANDIDATE_ORIGIN_PORT')
  }
  if (origin?.startsWith('http:') && values.cookieName.startsWith('__Host-')) {
    blockers.push('mismatch:INDEPENDENT_CANDIDATE_COOKIE_ORIGIN')
  }

  if (blockers.length > 0) return { ready: false, config: null, blockers: [...new Set(blockers)] }

  return {
    ready: true,
    blockers: [],
    config: {
      candidateId: INDEPENDENT_CANDIDATE_ID,
      track: INDEPENDENT_CANDIDATE_TRACK,
      databaseUrl: values.databaseUrl,
      redisUrl: values.redisUrl,
      storageNamespace: values.storageNamespace,
      cookieName: values.cookieName,
      sessionSecret: values.sessionSecret,
      port,
      origin: origin!,
      paymentWebhookNamespace: values.paymentWebhookNamespace,
      paymentIdempotencyNamespace: values.paymentIdempotencyNamespace,
      providerSideEffectNamespace: values.providerSideEffectNamespace,
    },
  }
}
