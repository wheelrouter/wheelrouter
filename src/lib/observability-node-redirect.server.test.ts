import type { RequestOptions } from 'node:https'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  postPublicWebhook,
  WebhookEgressError,
} from './observability-webhook-egress.server'

// These are the Node I/O boundaries, not replacements for the egress dependencies.
type ResponseFixture = { statusCode: number; destroy: () => void }
const boundary = vi.hoisted(() => ({
  lookup: vi.fn(),
  request: vi.fn<
    (url: URL, options: RequestOptions, respond: (response: ResponseFixture) => void) => {
      once: ReturnType<typeof vi.fn>
      end: ReturnType<typeof vi.fn>
    }
  >(),
  isWorkerRequestContext: vi.fn(() => false),
  unexpectedIO: vi.fn(() => {
    throw new Error('Unexpected I/O in offline Node egress acceptance')
  }),
}))

vi.mock('node:dns/promises', () => ({
  lookup: boundary.lookup,
  resolve4: boundary.unexpectedIO,
  resolve6: boundary.unexpectedIO,
  resolveTxt: boundary.unexpectedIO,
}))
vi.mock('node:https', () => ({
  request: boundary.request,
  get: boundary.unexpectedIO,
}))
vi.mock('node:http', () => ({
  request: boundary.unexpectedIO,
  get: boundary.unexpectedIO,
}))
vi.mock('#/lib/background-tasks.server', () => ({
  isWorkerRequestContext: boundary.isWorkerRequestContext,
}))
vi.mock('#/lib/observability-worker-transport.server', () => ({
  resolveWorkerWebhookAddresses: boundary.unexpectedIO,
  postWorkerWebhookToPublicHost: boundary.unexpectedIO,
}))

const fixtureSecrets = {
  query: 'fixture-original-query-secret',
  authorization: 'Bearer fixture-original-authorization-secret',
  signature: 'fixture-original-signature-secret',
  payload: 'fixture-original-payload-secret',
  location: 'https://169.254.169.254/private?token=fixture-location-secret',
  header: 'fixture-response-header-secret',
  body: 'fixture-response-body-secret',
  statusMessage: 'fixture-response-status-message-secret',
}

function input() {
  return {
    url: `https://hooks.example.com/events?token=${fixtureSecrets.query}`,
    headers: {
      authorization: fixtureSecrets.authorization,
      'x-ai-gateway-signature': fixtureSecrets.signature,
      'content-type': 'application/json',
      Host: 'attacker.example.com',
    },
    body: JSON.stringify({ metadata: fixtureSecrets.payload }),
    signal: new AbortController().signal,
  }
}

function respondWith(statusCode: number) {
  const destroy = vi.fn()
  const reads: PropertyKey[] = []
  // Trap every property access, including stream methods: a read of Location,
  // headers, status text, or any body API fails acceptance even if discarded.
  const response = new Proxy({
    statusCode,
    destroy,
    statusMessage: fixtureSecrets.statusMessage,
    headers: { location: fixtureSecrets.location, 'set-cookie': fixtureSecrets.header },
    rawHeaders: ['Location', fixtureSecrets.location, 'Set-Cookie', fixtureSecrets.header],
    body: fixtureSecrets.body,
  }, {
    get(target, property, receiver) {
      reads.push(property)
      return Reflect.get(target, property, receiver)
    },
  })
  const once = vi.fn()
  const end = vi.fn()
  boundary.request.mockImplementation((_url, _options, respond) => {
    end.mockImplementation(() => respond(response))
    return { once, end }
  })
  return { destroy, reads, once, end }
}

beforeEach(() => {
  vi.resetAllMocks()
  boundary.isWorkerRequestContext.mockReturnValue(false)
  vi.stubGlobal('fetch', boundary.unexpectedIO)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe.each([
  { address: '8.8.8.8', family: 4 },
  { address: '2606:4700:4700::1111', family: 6 },
])('default Node webhook egress over IPv$family', (address) => {
  beforeEach(() => {
    // A repeated resolution would rebind to a private address. Neither it nor
    // a request to the redirect destination may happen.
    boundary.lookup.mockResolvedValueOnce([address])
      .mockResolvedValue([{ address: '127.0.0.1', family: 4 }])
  })

  function expectSinglePinnedPost(
    sent: ReturnType<typeof input>,
    response: ReturnType<typeof respondWith>,
  ) {
    expect(boundary.isWorkerRequestContext).toHaveBeenCalledTimes(1)
    expect(boundary.lookup).toHaveBeenCalledExactlyOnceWith(
      'hooks.example.com', { all: true, verbatim: true },
    )
    expect(boundary.request).toHaveBeenCalledExactlyOnceWith(
      new URL(sent.url),
      {
        hostname: address.address,
        family: address.family,
        servername: 'hooks.example.com',
        headers: {
          authorization: fixtureSecrets.authorization,
          'x-ai-gateway-signature': fixtureSecrets.signature,
          'content-type': 'application/json',
          host: 'hooks.example.com',
        },
        method: 'POST',
        agent: false,
        signal: sent.signal,
      },
      expect.any(Function),
    )
    expect(response.once).toHaveBeenCalledExactlyOnceWith('error', expect.any(Function))
    expect(response.end).toHaveBeenCalledExactlyOnceWith(sent.body)
    expect(response.destroy).toHaveBeenCalledExactlyOnceWith()
    expect(response.reads).toEqual(['statusCode', 'destroy'])
    expect(boundary.unexpectedIO).not.toHaveBeenCalled()
  }

  it('accepts HTTP 204 through the actual pinned Node transport', async () => {
    const sent = input()
    const response = respondWith(204)

    await expect(postPublicWebhook(sent)).resolves.toBeUndefined()

    expectSinglePinnedPost(sent, response)
  })

  it.each([301, 302, 303, 307, 308])(
    'does not follow HTTP %i or expose untrusted response secrets',
    async (status) => {
      const sent = input()
      const response = respondWith(status)

      const error: unknown = await postPublicWebhook(sent).then(
        () => undefined,
        (reason: unknown) => reason,
      )

      expect(error).toBeInstanceOf(WebhookEgressError)
      if (!(error instanceof WebhookEgressError)) throw new Error('Expected typed rejection')
      expect(error.message).toBe('Webhook endpoint rejected the event.')
      expect({ ...error }).toStrictEqual({
        name: 'WebhookEgressError', code: 'http_rejected', status,
      })
      expect(error).not.toHaveProperty('cause')
      // Inspect non-enumerable fields too, so message/stack cannot conceal a leak.
      const diagnostic = `${String(error)} ${JSON.stringify(
        Object.getOwnPropertyDescriptors(error),
      )}`
      for (const secret of Object.values(fixtureSecrets)) {
        expect(diagnostic).not.toContain(secret)
      }
      expect(diagnostic).not.toContain('hooks.example.com')
      expect(diagnostic).not.toContain('169.254.169.254')
      expectSinglePinnedPost(sent, response)
    },
  )
})
