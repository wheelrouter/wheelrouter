import { describe, expect, it, vi } from 'vitest'
import { postPublicWebhook, WebhookEgressError, type WebhookEgressDependencies } from './observability-webhook-egress.server'
import { postWorkerWebhookToPublicHost, resolveWorkerWebhookAddresses, serializeWebhookRequest, type WorkerConnect } from './observability-worker-transport.server'

const url = new URL('https://hooks.example.com/ingest?key=fixture')
const address = { address: '8.8.8.8', family: 4 as const }
function sockets(response = 'HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n') {
  const writes = vi.fn()
  const closed = vi.fn().mockResolvedValue(undefined)
  const tls = {
    opened: Promise.resolve({}), closed: Promise.resolve(),
    readable: new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new TextEncoder().encode(response)); controller.close() } }),
    writable: new WritableStream<Uint8Array>({ write: writes }),
    close: closed,
  }
  const connect = vi.fn<WorkerConnect>().mockReturnValue(tls)
  return { connect, writes, closed, tls }
}

const redirectLocations = [
  { target: 'loopback', location: 'http://127.0.0.1/private?token=fixture-loopback-token' },
  { target: 'metadata', location: 'http://169.254.169.254/latest/meta-data/iam/security-credentials/' },
  { target: 'private IPv6', location: 'https://[fd00::1]/private?token=fixture-ipv6-token' },
  { target: 'URL credentials', location: 'https://fixture-user:fixture-password@redirect.example.com/private?token=fixture-location-token' },
]
const redirectCases = [301, 302, 303, 307, 308].flatMap(status =>
  redirectLocations.flatMap(target =>
    [false, true].map(fragmented => ({ status, ...target, fragmented })),
  ),
)
const responseSecret = 'fixture-response-secret-do-not-retain'
const payloadSecret = 'fixture-response-payload-do-not-retain'
const requestSecret = 'fixture-authorization-secret-do-not-retain'
const requestBody = '{"event":"fixture-private-event-do-not-retain"}'

function redirectSockets(status: number, location: string, fragmented: boolean) {
  const fixture = sockets()
  const payload = JSON.stringify({ secret: payloadSecret, location })
  const response = `HTTP/1.1 ${status} ${responseSecret}\r\nLocation: ${location}\r\nX-Fixture-Secret: ${responseSecret}\r\nContent-Length: ${new TextEncoder().encode(payload).length}\r\n\r\n${payload}`
  const headerEnd = response.indexOf('\r\n\r\n')
  const bodyPrefixLength = payload.indexOf(payloadSecret) + payloadSecret.length
  // Split the status, Location value, and every byte of the header terminator.
  // Include body bytes in the final header read, with more body left unread.
  const splitPoints = fragmented
    ? [0, 10, response.indexOf(location) + 9, headerEnd + 1, headerEnd + 2, headerEnd + 3, headerEnd + 4 + bodyPrefixLength]
    : [0, headerEnd + 4 + bodyPrefixLength]
  const chunks = splitPoints.slice(1).map((end, index) => response.slice(splitPoints[index], end))
  const headerReads = chunks.length
  chunks.push(response.slice(splitPoints[splitPoints.length - 1]))
  const cancel = vi.fn()
  let nextChunk = 0
  const pull = vi.fn((controller: ReadableStreamDefaultController<Uint8Array>) => {
    const chunk = chunks[nextChunk++]
    if (chunk === undefined) controller.close()
    else controller.enqueue(new TextEncoder().encode(chunk))
  })
  // Disable read-ahead so a read past the headers is observable.
  fixture.tls.readable = new ReadableStream<Uint8Array>({ pull, cancel }, { highWaterMark: 0 })
  return { ...fixture, pull, cancel, headerReads, response }
}

function expectSingleRedirectExchange(fixture: ReturnType<typeof redirectSockets>, location: string) {
  expect(fixture.connect).toHaveBeenCalledExactlyOnceWith({ hostname: url.hostname, port: 443 }, { secureTransport: 'on' })
  expect(fixture.writes).toHaveBeenCalledOnce()
  const request = new TextDecoder().decode(fixture.writes.mock.calls[0][0])
  expect(request).toContain(`POST ${url.pathname}${url.search} HTTP/1.1\r\nHost: ${url.host}\r\n`)
  expect(request).toContain(`authorization: ${requestSecret}\r\n`)
  expect(request).toContain(`\r\n\r\n${requestBody}`)
  expect(request).not.toContain(location)
  expect(request).not.toContain(responseSecret)
  expect(request).not.toContain(payloadSecret)
  expect(fixture.pull).toHaveBeenCalledTimes(fixture.headerReads)
  expect(fixture.closed).toHaveBeenCalledOnce()
  expect(fixture.tls.readable.locked).toBe(false)
  expect(fixture.tls.writable.locked).toBe(false)
  // Workers cleanup closes the socket; it does not explicitly cancel the reader.
  expect(fixture.cancel).not.toHaveBeenCalled()
}

describe('Workers platform-protected HTTPS webhook transport', () => {
  it('uses native TLS for the original hostname and sends a fixed Host header', async () => {
    const fixture = sockets()
    const result = await postWorkerWebhookToPublicHost(url, address, { authorization: 'fixture', host: 'attacker.invalid', 'content-length': '999' }, '你好', new AbortController().signal, fixture.connect)
    expect(result).toBe(204)
    expect(fixture.connect).toHaveBeenCalledWith({ hostname: 'hooks.example.com', port: 443 }, { secureTransport: 'on' })
    const request = new TextDecoder().decode(fixture.writes.mock.calls[0][0])
    expect(request).toContain('POST /ingest?key=fixture HTTP/1.1\r\nHost: hooks.example.com\r\n')
    expect(request).toContain('Content-Length: 6\r\nConnection: close\r\n\r\n你好')
    expect(request).not.toContain('attacker.invalid')
    expect(request).not.toContain('999')
    expect(fixture.closed).toHaveBeenCalledOnce()
  })
  it.each<Record<string, string>>([
    { authorization: 'fixture\r\nHost: internal' },
    { 'authorization\r\nX-Hijack': 'fixture' },
    { 'bad header': 'fixture' },
    { authorization: 'fixture\u0000' },
  ])('rejects header injection without opening a connection: %j', async (headers) => {
    const fixture = sockets()
    await expect(postWorkerWebhookToPublicHost(url, address, headers, '{}', new AbortController().signal, fixture.connect)).rejects.toThrow('Invalid webhook HTTP header')
    expect(fixture.connect).not.toHaveBeenCalled()
  })
  it('never follows a redirect', async () => {
    const fixture = sockets('HTTP/1.1 302 Found\r\nLocation: http://127.0.0.1/\r\n\r\n')
    expect(await postWorkerWebhookToPublicHost(url, address, {}, '{}', new AbortController().signal, fixture.connect)).toBe(302)
    expect(fixture.connect).toHaveBeenCalledOnce()
    expect(fixture.closed).toHaveBeenCalledOnce()
  })
  it.each(redirectCases)('does not follow redirects: $status to $target (fragmented=$fragmented)', async ({ status, location, fragmented }) => {
    const fixture = redirectSockets(status, location, fragmented)
    const result = await postWorkerWebhookToPublicHost(url, address, { authorization: requestSecret }, requestBody, new AbortController().signal, fixture.connect)

    expect(result).toBe(status)
    expectSingleRedirectExchange(fixture, location)
  })
  it.each(redirectCases)('exposes only safe http_rejected status for $status to $target (fragmented=$fragmented)', async ({ status, location, fragmented }) => {
    const fixture = redirectSockets(status, location, fragmented)
    const resolve4 = vi.fn().mockResolvedValue([address.address])
    const resolve6 = vi.fn().mockResolvedValue([])
    const dependencies = {
      lookupAddresses: vi.fn<WebhookEgressDependencies['lookupAddresses']>(hostname =>
        resolveWorkerWebhookAddresses(hostname, { resolve4, resolve6 }),
      ),
      post: vi.fn<WebhookEgressDependencies['post']>((target, publicAddress, headers, body, signal) =>
        postWorkerWebhookToPublicHost(target, publicAddress, headers, body, signal, fixture.connect),
      ),
    }
    const signal = new AbortController().signal
    const error: unknown = await postPublicWebhook({
      url: url.href, headers: { authorization: requestSecret }, body: requestBody, signal,
    }, dependencies).catch((error: unknown) => error)

    expect(error).toBeInstanceOf(WebhookEgressError)
    if (!(error instanceof WebhookEgressError)) throw new Error('Expected a safe webhook rejection')
    expect(error.message).toBe('Webhook endpoint rejected the event.')
    expect({ ...error }).toEqual({ name: 'WebhookEgressError', code: 'http_rejected', status })
    // Inspect non-enumerable fields too: JSON.stringify(error) alone omits stack/cause.
    expect(Object.getOwnPropertyNames(error).sort()).toEqual(['code', 'message', 'name', 'stack', 'status'])
    expect(Object.getOwnPropertySymbols(error)).toEqual([])
    const retained = JSON.stringify(Object.getOwnPropertyDescriptors(error))
    for (const sensitive of [url.href, location, requestSecret, 'fixture-private-event-do-not-retain', responseSecret, payloadSecret, fixture.response, 'HTTP/1.1', 'Location:', 'fixture-user', 'fixture-password', 'fixture-location-token']) {
      expect(retained).not.toContain(sensitive)
    }
    expect(error).not.toHaveProperty('cause')
    expect(dependencies.lookupAddresses).toHaveBeenCalledExactlyOnceWith(url.hostname)
    expect(resolve4).toHaveBeenCalledExactlyOnceWith(url.hostname)
    expect(resolve6).toHaveBeenCalledExactlyOnceWith(url.hostname)
    expect(dependencies.post).toHaveBeenCalledExactlyOnceWith(url, address, { authorization: requestSecret }, requestBody, signal)
    expectSingleRedirectExchange(fixture, location)
  })
  it.each(['HTTP/2 200\r\n\r\n', `HTTP/1.1 200 OK\r\nPadding: ${'x'.repeat(17_000)}\r\n\r\n`, 'HTTP/1.1 200 OK\r\n'])('closes malformed, oversized or truncated responses', async (response) => {
    const fixture = sockets(response)
    await expect(postWorkerWebhookToPublicHost(url, address, {}, '{}', new AbortController().signal, fixture.connect)).rejects.toThrow()
    expect(fixture.closed).toHaveBeenCalledOnce()
  })
  it('closes a stalled TLS socket on timeout/abort', async () => {
    const fixture = sockets()
    fixture.tls.opened = new Promise(() => {})
    const abort = new AbortController()
    const result = postWorkerWebhookToPublicHost(url, address, {}, '{}', abort.signal, fixture.connect)
    await vi.waitFor(() => expect(fixture.connect).toHaveBeenCalledOnce())
    abort.abort()
    await expect(result).rejects.toThrow('aborted')
    expect(fixture.closed).toHaveBeenCalled()
    expect(fixture.writes).not.toHaveBeenCalled()
  })
  it('does not send when the platform rejects a connection or TLS certificate', async () => {
    const fixture = sockets()
    fixture.tls.opened = Promise.reject(new Error('proxy destination rejected'))
    await expect(postWorkerWebhookToPublicHost(url, address, {}, '{}', new AbortController().signal, fixture.connect)).rejects.toThrow('proxy destination rejected')
    expect(fixture.closed).toHaveBeenCalledOnce()
    expect(fixture.writes).not.toHaveBeenCalled()
  })
  it('rejects an already-aborted request before connection', async () => {
    const fixture = sockets()
    const abort = new AbortController(); abort.abort()
    await expect(postWorkerWebhookToPublicHost(url, address, {}, '{}', abort.signal, fixture.connect)).rejects.toThrow()
    expect(fixture.connect).not.toHaveBeenCalled()
  })
  it('rejects insecure endpoints in the serializer', () => {
    expect(() => serializeWebhookRequest(new URL('http://hooks.example.com'), {}, '{}')).toThrow()
  })
})

describe('Worker-supported DNS resolution', () => {
  it('collects both address families so the egress policy can reject mixed results', async () => {
    expect(await resolveWorkerWebhookAddresses('hooks.example.com', {
      resolve4: async () => ['8.8.8.8'], resolve6: async () => ['::1'],
    })).toEqual([{ address: '8.8.8.8', family: 4 }, { address: '::1', family: 6 }])
  })
  it('allows an absent record type but fails closed on resolver failures', async () => {
    expect(await resolveWorkerWebhookAddresses('hooks.example.com', {
      resolve4: async () => ['8.8.8.8'], resolve6: async () => { throw { code: 'ENODATA' } },
    })).toEqual([{ address: '8.8.8.8', family: 4 }])
    await expect(resolveWorkerWebhookAddresses('hooks.example.com', {
      resolve4: async () => ['8.8.8.8'], resolve6: async () => { throw { code: 'ETIMEOUT' } },
    })).rejects.toThrow('resolution failed')
  })
})
