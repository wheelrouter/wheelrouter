import { describe, expect, it, vi } from 'vitest'
import { parsePublicWebhookUrl, postPublicWebhook, WebhookEgressError, type WebhookEgressDependencies } from './observability-webhook-egress.server'

const input = () => ({ url: 'https://hooks.example.com/event', headers: { authorization: 'fixture', host: '127.0.0.1', 'proxy-authorization': 'fixture' }, body: '{}', signal: new AbortController().signal })
function dependencies() {
  return {
    lookupAddresses: vi.fn<WebhookEgressDependencies['lookupAddresses']>().mockResolvedValue([{ address: '8.8.8.8', family: 4 }]),
    post: vi.fn<WebhookEgressDependencies['post']>().mockResolvedValue(204),
  }
}
describe('public webhook egress', () => {
  it.each(['http://hooks.example.com', 'https://localhost', 'https://127.1', 'https://10.0.0.1', 'https://169.254.169.254', 'https://[::1]', 'https://[::ffff:127.0.0.1]', 'https://[2002:7f00:1::]', 'https://hooks.example.com:8443', 'https://user:password@hooks.example.com'])('rejects unsafe target %s', url => {
    expect(parsePublicWebhookUrl(url)).toBeNull()
  })
  it('rejects mixed public/private DNS answers without sending', async () => {
    const deps = dependencies()
    deps.lookupAddresses.mockResolvedValue([{ address: '8.8.8.8', family: 4 }, { address: '10.0.0.1', family: 4 }])
    await expect(postPublicWebhook(input(), deps)).rejects.toMatchObject({
      code: 'dns_rejected',
      message: 'Webhook destination DNS response was rejected.',
    })
    expect(deps.post).not.toHaveBeenCalled()
  })
  it('pins a validated IP and strips connection override headers', async () => {
    const deps = dependencies()
    await postPublicWebhook(input(), deps)
    expect(deps.lookupAddresses).toHaveBeenCalledTimes(1)
    expect(deps.post).toHaveBeenCalledWith(new URL(input().url), { address: '8.8.8.8', family: 4 }, { authorization: 'fixture' }, '{}', expect.any(AbortSignal))
  })
  it.each([302, 404, 429, 500])('preserves rejected HTTP status %i without following', async status => {
    const deps = dependencies()
    deps.post.mockResolvedValue(status)
    await expect(postPublicWebhook(input(), deps)).rejects.toMatchObject({
      code: 'http_rejected',
      message: 'Webhook endpoint rejected the event.',
      status,
    })
    expect(deps.post).toHaveBeenCalledTimes(1)
  })
  it('classifies unsafe literal targets without exposing the URL', async () => {
    const deps = dependencies()
    const secretUrl = 'https://127.0.0.1/private?token=do-not-log'
    const result = postPublicWebhook({ ...input(), url: secretUrl }, deps)
    await expect(result).rejects.toMatchObject({
      code: 'ssrf_rejected',
      message: 'Webhook destination is not public.',
    })
    await expect(result).rejects.not.toThrow(secretUrl)
    expect(deps.lookupAddresses).not.toHaveBeenCalled()
    expect(deps.post).not.toHaveBeenCalled()
  })
  it('classifies malformed destination URLs with a stable safe code', async () => {
    const deps = dependencies()
    await expect(
      postPublicWebhook({ ...input(), url: 'not a URL with secret-token' }, deps),
    ).rejects.toMatchObject({
      code: 'url_rejected',
      message: 'Webhook destination URL was rejected.',
    })
    expect(deps.lookupAddresses).not.toHaveBeenCalled()
    expect(deps.post).not.toHaveBeenCalled()
  })
  it('classifies DNS lookup failures without exposing DNS details', async () => {
    const deps = dependencies()
    deps.lookupAddresses.mockRejectedValue(new Error('secret.internal resolved to 10.0.0.8'))
    const result = postPublicWebhook(input(), deps)
    await expect(result).rejects.toMatchObject({
      code: 'dns_lookup_failed',
      message: 'Webhook destination DNS lookup failed.',
    })
    await expect(result).rejects.not.toThrow('secret.internal')
    await expect(result).rejects.not.toThrow('10.0.0.8')
    expect(deps.post).not.toHaveBeenCalled()
  })
  it('classifies transport failures without exposing request secrets', async () => {
    const deps = dependencies()
    deps.post.mockRejectedValue(new Error('https://hooks.example.com/event authorization=fixture'))
    const result = postPublicWebhook(input(), deps)
    await expect(result).rejects.toEqual(expect.any(WebhookEgressError))
    await expect(result).rejects.toMatchObject({
      code: 'transport_failed',
      message: 'Webhook delivery failed.',
    })
    await expect(result).rejects.not.toThrow('authorization=fixture')
  })
  it('aborts stalled DNS before any network send', async () => {
    const deps = dependencies()
    deps.lookupAddresses.mockReturnValue(new Promise(() => {}))
    const controller = new AbortController()
    const result = postPublicWebhook({ ...input(), signal: controller.signal }, deps)
    controller.abort()
    await expect(result).rejects.toMatchObject({
      code: 'request_aborted',
      message: 'Webhook delivery was aborted.',
    })
    expect(deps.post).not.toHaveBeenCalled()
  })
})
