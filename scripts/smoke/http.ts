import { ProxyAgent, setGlobalDispatcher } from 'undici'

export const baseUrl = process.env.SMOKE_BASE_URL ?? 'http://localhost:3000'

const DEFAULT_FETCH_TIMEOUT_MS = 30_000
const smokeFetchTimeoutMs = readSmokeFetchTimeoutMs()
const nativeFetch = globalThis.fetch.bind(globalThis)
const shouldCacheSmokeText = process.env.SMOKE_TEXT_CACHE !== '0'
const smokeTextCache = new Map<string, Promise<string>>()
let fetchConfigured = false

export function configureFetchProxy() {
  const proxyUrl =
    process.env.SMOKE_PROXY ??
    (isLocalSmokeTarget(baseUrl)
      ? undefined
      : (process.env.HTTPS_PROXY ??
        process.env.https_proxy ??
        process.env.HTTP_PROXY ??
        process.env.http_proxy))

  if (!proxyUrl) {
    configureSmokeFetchTimeout()
    return
  }

  // Node's built-in fetch does not automatically honor shell proxy variables.
  // Hosted smoke runs from local developer machines as well as CI, so explicitly
  // wiring undici keeps release checks honest in proxied network environments.
  setGlobalDispatcher(new ProxyAgent(proxyUrl))
  configureSmokeFetchTimeout()
}

function isLocalSmokeTarget(target: string) {
  try {
    const url = new URL(target)
    return ['localhost', '127.0.0.1', '::1'].includes(url.hostname)
  } catch {
    return false
  }
}

function configureSmokeFetchTimeout() {
  if (fetchConfigured) {
    return
  }

  fetchConfigured = true
  globalThis.fetch = async (input, init) => {
    if (init?.signal || smokeFetchTimeoutMs <= 0) {
      return nativeFetch(input, init)
    }

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), smokeFetchTimeoutMs)

    try {
      return await nativeFetch(input, {
        ...init,
        signal: controller.signal,
      })
    } catch (error) {
      if (controller.signal.aborted) {
        throw new Error(
          `Smoke fetch timed out after ${smokeFetchTimeoutMs}ms: ${readFetchUrl(
            input,
          )}`,
          { cause: error },
        )
      }

      throw error
    } finally {
      clearTimeout(timeout)
    }
  }
}

function readSmokeFetchTimeoutMs() {
  const raw = process.env.SMOKE_FETCH_TIMEOUT_MS
  if (!raw) {
    return DEFAULT_FETCH_TIMEOUT_MS
  }

  const value = Number(raw)
  return Number.isSafeInteger(value) && value >= 0
    ? value
    : DEFAULT_FETCH_TIMEOUT_MS
}

function readFetchUrl(input: RequestInfo | URL) {
  if (typeof input === 'string') {
    return input
  }

  if (input instanceof URL) {
    return input.href
  }

  return input.url
}

export async function expectStatus(
  path: string,
  status: number,
  bearerToken?: string,
  method = 'GET',
) {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: bearerToken ? { authorization: `Bearer ${bearerToken}` } : undefined,
    method,
  })
  assert(response.status === status, `${path} returned ${response.status}`)
}

export async function expectJsonStatus(
  path: string,
  status: number | Array<number>,
  body: unknown,
  method = 'POST',
) {
  const response = await fetch(`${baseUrl}${path}`, {
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
    method,
  })
  const statuses = Array.isArray(status) ? status : [status]
  assert(statuses.includes(response.status), `${path} returned ${response.status}`)
}

export async function expectText(path: string, text: string) {
  // Public pages are conversion-critical, so smoke checks assert a small piece
  // of server-rendered body copy instead of only checking HTTP 200. Browser
  // locale hydration is covered by visual/browser checks; this fetch-based
  // smoke stays cheap enough for local and hosted release gates.
  const body = await readSmokeText(path)
  assert(body.includes(text), `${path} did not include expected text: ${text}`)
}

async function readSmokeText(path: string) {
  const url = `${baseUrl}${path}`
  if (!shouldCacheSmokeText) {
    return fetchSmokeText(path, url)
  }

  let cached = smokeTextCache.get(url)
  if (!cached) {
    cached = fetchSmokeText(path, url)
    smokeTextCache.set(url, cached)
  }

  return cached
}

async function fetchSmokeText(path: string, url: string) {
  const response = await fetch(url)
  assert(response.ok, `${path} returned ${response.status}`)
  return response.text()
}

export async function expectOpenAIError(
  path: string,
  bearerToken: string,
  status: number,
  code: string,
) {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: { authorization: `Bearer ${bearerToken}` },
  })
  assert(response.status === status, `${path} returned ${response.status}`)
  const body = (await response.json()) as { error?: { code?: string } }
  assert(
    body.error?.code === code,
    `${path} returned error code ${body.error?.code ?? 'missing'}, expected ${code}`,
  )
}

export async function expectOpenAIJsonError(
  path: string,
  bearerToken: string,
  status: number,
  code: string,
  body: unknown,
) {
  const response = await fetch(`${baseUrl}${path}`, {
    body: JSON.stringify(body),
    headers: {
      authorization: `Bearer ${bearerToken}`,
      'content-type': 'application/json',
    },
    method: 'POST',
  })
  assert(response.status === status, `${path} returned ${response.status}`)
  const responseBody = (await response.json()) as { error?: { code?: string } }
  assert(
    responseBody.error?.code === code,
    `${path} returned error code ${responseBody.error?.code ?? 'missing'}, expected ${code}`,
  )
}

export async function expectControlPlaneJsonError({
  body,
  code,
  method = 'POST',
  path,
  status,
  token,
}: {
  body: unknown
  code: string
  method?: string
  path: string
  status: number
  token: string
}) {
  const response = await fetch(`${baseUrl}${path}`, {
    body: JSON.stringify(body),
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    method,
  })
  assert(response.status === status, `${path} returned ${response.status}`)

  const responseBody = (await response.json()) as { code?: string }
  // Internal control-plane endpoints intentionally use a compact envelope,
  // unlike OpenAI-compatible inference routes. Keeping this helper separate
  // prevents smoke tests from hiding accidental envelope drift.
  assert(
    responseBody.code === code,
    `${path} returned error code ${responseBody.code ?? 'missing'}, expected ${code}`,
  )
}

export async function readOpenAICompatibleError(response: Response) {
  try {
    const body = (await response.json()) as {
      error?: {
        code?: string
        message?: string
        type?: string
      }
    }
    const code = body.error?.code ?? 'unknown_error'
    const message = body.error?.message ?? 'No error message returned.'
    return `/v1/chat/completions returned ${response.status} ${code}: ${message}`
  } catch {
    return `/v1/chat/completions returned ${response.status}`
  }
}

export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message)
  }
}
