import {
  matchesExpectedDeploymentCommit,
  readExpectedDeploymentCommit,
} from '../lib/hosted-deployment-commit'

type Assertion = {
  name: string
  passed: boolean
  value?: unknown
}

type Probe = {
  cacheControl: string
  contentType: string
  json: unknown
  status: number
}

const expectedCommit = readExpectedDeploymentCommit(
  process.env.HOSTED_DEPLOYMENT_EXPECT_COMMIT,
)
const baseUrl = readBaseUrl()
const timeoutMs = readPositiveInteger(
  process.env.HOSTED_DEPLOYMENT_TIMEOUT_MS,
  90_000,
)
const retryIntervalMs = readPositiveInteger(
  process.env.HOSTED_DEPLOYMENT_RETRY_INTERVAL_MS,
  1_000,
)
const assertions: Array<Assertion> = []
const startedAt = Date.now()

const health = await waitForProbe('/api/health', (probe) => {
  const body = readRecord(probe.json)
  return (
    probe.status === 200 &&
    probe.contentType.includes('application/json') &&
    probe.cacheControl.includes('no-store') &&
    body.object === 'deployment_liveness' &&
    body.status === 'ok' &&
    isIsoDate(body.checked_at) &&
    matchesExpectedDeploymentCommit(body.commit, expectedCommit)
  )
})
assert(
  health.status === 200 &&
    health.contentType.includes('application/json') &&
    health.cacheControl.includes('no-store') &&
    readRecord(health.json).object === 'deployment_liveness' &&
    readRecord(health.json).status === 'ok' &&
    isIsoDate(readRecord(health.json).checked_at) &&
    matchesExpectedDeploymentCommit(
      readRecord(health.json).commit,
      expectedCommit,
    ),
  'hosted_liveness_returns_healthy_json',
  {
    ...summarize(health),
    commit: readRecord(health.json).commit ?? null,
    expected_commit: expectedCommit,
  },
)

const readiness = await waitForProbe('/api/readiness', (probe) => {
  const body = readRecord(probe.json)
  const checks = readRecord(body.checks)
  return (
    probe.status === 200 &&
    probe.contentType.includes('application/json') &&
    probe.cacheControl.includes('no-store') &&
    body.object === 'deployment_readiness' &&
    body.status === 'ready' &&
    isIsoDate(body.checked_at) &&
    checks.database === 'ready' &&
    checks.server === 'ready' &&
    matchesExpectedDeploymentCommit(body.commit, expectedCommit)
  )
})
const readinessBody = readRecord(readiness.json)
const readinessChecks = readRecord(readinessBody.checks)
assert(
  readiness.status === 200 &&
    readiness.contentType.includes('application/json') &&
    readiness.cacheControl.includes('no-store') &&
    readinessBody.object === 'deployment_readiness' &&
    readinessBody.status === 'ready' &&
    isIsoDate(readinessBody.checked_at) &&
    readinessChecks.database === 'ready' &&
    readinessChecks.server === 'ready' &&
    matchesExpectedDeploymentCommit(readinessBody.commit, expectedCommit),
  'hosted_readiness_verifies_database',
  {
    ...summarize(readiness),
    commit: readinessBody.commit ?? null,
    expected_commit: expectedCommit,
  },
)

const session = await probe(new URL('/api/auth/get-session', baseUrl).toString())
assert(
  session.status === 200 &&
    session.contentType.includes('application/json') &&
    session.json === null,
  'hosted_auth_session_handler_returns_unauthenticated_json',
  summarize(session),
)

const firstPartyChat = await probe(
  new URL('/api/chat/completions', baseUrl).toString(),
  {
    body: JSON.stringify({
      messages: [{ content: 'Hosted auth boundary probe', role: 'user' }],
      model: 'openai/gpt-4.1-mini',
      stream: false,
    }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  },
)
const firstPartyChatError = readRecord(readRecord(firstPartyChat.json).error)
assert(
  firstPartyChat.status === 401 &&
    firstPartyChat.contentType.includes('application/json') &&
    firstPartyChat.cacheControl.includes('no-store') &&
    firstPartyChatError.code === 'invalid_session' &&
    firstPartyChatError.type === 'authentication_error',
  'hosted_first_party_chat_rejects_missing_session',
  {
    ...summarize(firstPartyChat),
    error_code: firstPartyChatError.code ?? null,
    error_type: firstPartyChatError.type ?? null,
  },
)

if (process.env.HOSTED_DEPLOYMENT_EXPECT_GOOGLE_OAUTH === '1') {
  const callbackUrl = new URL('/dashboard', baseUrl).toString()
  const oauth = await probe(
    new URL('/api/auth/sign-in/social', baseUrl).toString(),
    {
      body: JSON.stringify({
        callbackURL: callbackUrl,
        disableRedirect: true,
        provider: 'google',
      }),
      headers: {
        'content-type': 'application/json',
        origin: baseUrl.origin,
      },
      method: 'POST',
    },
  )
  const oauthBody = readRecord(oauth.json)
  const authorizationUrl = readUrl(oauthBody.url)
  const expectedRedirectUri = new URL(
    '/api/auth/callback/google',
    baseUrl,
  ).toString()

  assert(
    oauth.status === 200 &&
      oauth.contentType.includes('application/json') &&
      oauthBody.redirect === false &&
      authorizationUrl?.searchParams.get('redirect_uri') ===
        expectedRedirectUri,
    'hosted_google_oauth_uses_current_public_callback_origin',
    {
      expected_redirect_uri: expectedRedirectUri,
      redirect_uri:
        authorizationUrl?.searchParams.get('redirect_uri') ?? null,
      status: oauth.status,
    },
  )
}

const failed = assertions.filter((assertion) => !assertion.passed)
const result = {
  assertions,
  base_url: baseUrl.origin,
  duration_ms: Date.now() - startedAt,
  object: 'hosted_deployment_smoke',
  ready: failed.length === 0,
  status: failed.length === 0 ? 'passed' : 'failed',
  summary: {
    failed_assertions: failed.length,
    passed_assertions: assertions.length - failed.length,
    total_assertions: assertions.length,
  },
}

process.stdout.write(
  `${process.argv.includes('--json') ? JSON.stringify(result, null, 2) : result.status}\n`,
)
if (failed.length > 0) process.exitCode = 1

function assert(passed: boolean, name: string, value?: unknown) {
  assertions.push({ name, passed, ...(value === undefined ? {} : { value }) })
}

function readBaseUrl() {
  const raw =
    process.env.RELEASE_GATE_BASE_URL ?? process.env.SMOKE_BASE_URL ?? ''
  let url: URL

  try {
    url = new URL(raw)
  } catch {
    throw new Error(
      'Set RELEASE_GATE_BASE_URL or SMOKE_BASE_URL to an absolute HTTP(S) URL.',
    )
  }

  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Hosted deployment smoke only supports HTTP(S) URLs.')
  }

  url.pathname = '/'
  url.search = ''
  url.hash = ''
  return url
}

function readPositiveInteger(raw: string | undefined, fallback: number) {
  if (!raw) return fallback
  const value = Number(raw)
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`Expected a positive integer, received "${raw}".`)
  }
  return value
}

async function waitForProbe(
  path: string,
  accept: (probe: Probe) => boolean,
): Promise<Probe> {
  const deadline = Date.now() + timeoutMs
  let lastProbe: Probe = {
    cacheControl: '',
    contentType: '',
    json: undefined,
    status: 0,
  }
  let lastError: unknown

  while (Date.now() < deadline) {
    try {
      lastProbe = await probe(new URL(path, baseUrl).toString())
      if (accept(lastProbe)) return lastProbe
      lastError = new Error(`Received HTTP ${lastProbe.status}.`)
    } catch (error) {
      lastError = error
    }

    await new Promise((resolve) => setTimeout(resolve, retryIntervalMs))
  }

  if (lastProbe.status === 0 && lastError) {
    return lastProbe
  }

  return lastProbe
}

async function probe(url: string, init?: RequestInit): Promise<Probe> {
  const headers = new Headers(init?.headers)
  headers.set('cache-control', 'no-cache')

  const response = await fetch(url, {
    ...init,
    headers,
    redirect: 'manual',
    signal: AbortSignal.timeout(Math.min(timeoutMs, 10_000)),
  })
  const body = await response.text()
  let json: unknown

  try {
    json = JSON.parse(body)
  } catch {
    json = undefined
  }

  return {
    cacheControl: response.headers.get('cache-control') ?? '',
    contentType: response.headers.get('content-type') ?? '',
    json,
    status: response.status,
  }
}

function readUrl(input: unknown) {
  if (typeof input !== 'string') return null

  try {
    return new URL(input)
  } catch {
    return null
  }
}

function readRecord(input: unknown): Record<string, unknown> {
  return input && typeof input === 'object'
    ? (input as Record<string, unknown>)
    : {}
}

function summarize(probeResult: Probe) {
  return {
    cache_control: probeResult.cacheControl || null,
    content_type: probeResult.contentType || null,
    object: readRecord(probeResult.json).object ?? null,
    status: probeResult.status,
  }
}

function isIsoDate(input: unknown) {
  return (
    typeof input === 'string' &&
    Number.isFinite(Date.parse(input)) &&
    input.includes('T')
  )
}
