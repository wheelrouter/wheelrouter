import { describe, expect, it } from 'vitest'

import {
  doesVerificationBodyContainToken,
  doesVerificationTxtContainToken,
  getDeveloperAppVerificationTxtRecord,
  getDeveloperAppVerificationUrls,
  isPublicAppVerificationAddress,
  parseAppVerificationUrl,
  verifyAppOwnership,
  type AppVerificationDependencies,
} from './app-verification'

describe('app verification helpers', () => {
  it('uses only the fixed well-known file for HTTP ownership proof', () => {
    expect(getDeveloperAppVerificationUrls('https://example.com/app')).toEqual([
      'https://example.com/.well-known/ai-gateway-app-verification.txt',
    ])
  })

  it('derives the DNS TXT record name from the app hostname', () => {
    expect(
      getDeveloperAppVerificationTxtRecord('https://console.example.com/app'),
    ).toBe('_ai-gateway.console.example.com')
  })

  it('matches the exact ownership token inside a response body', () => {
    expect(
      doesVerificationBodyContainToken(
        '<meta name="ai-gateway" content="agw-app-verify=abc">',
        'agw-app-verify=abc',
      ),
    ).toBe(true)
  })

  it('matches split DNS TXT chunks as one token', () => {
    expect(
      doesVerificationTxtContainToken(
        [['agw-app-', 'verify=abc'], ['other=value']],
        'agw-app-verify=abc',
      ),
    ).toBe(true)
  })

  it('accepts only credential-free HTTPS targets on port 443', () => {
    expect(parseAppVerificationUrl('https://example.com/app')?.toString()).toBe(
      'https://example.com/app',
    )
    expect(parseAppVerificationUrl('http://example.com/app')).toBeNull()
    expect(parseAppVerificationUrl('https://example.com:8443/app')).toBeNull()
    expect(parseAppVerificationUrl('https://user:pass@example.com/app')).toBeNull()
    expect(parseAppVerificationUrl('https://localhost/app')).toBeNull()
  })

  it('rejects private and special-use network addresses', () => {
    for (const address of [
      '0.0.0.0',
      '10.0.0.1',
      '100.64.0.1',
      '127.0.0.1',
      '169.254.169.254',
      '172.16.0.1',
      '192.168.1.1',
      '198.18.0.1',
      '::',
      '::1',
      '::ffff:127.0.0.1',
      'fc00::1',
      'fe80::1',
      'ff02::1',
    ]) {
      expect(isPublicAppVerificationAddress(address), address).toBe(false)
    }

    expect(isPublicAppVerificationAddress('8.8.8.8')).toBe(true)
    expect(isPublicAppVerificationAddress('2606:4700:4700::1111')).toBe(true)
  })

  it('accepts an exact TXT proof only after public DNS resolution', async () => {
    let requests = 0
    const dependencies = fakeDependencies({
      requestBody: async () => {
        requests += 1
        throw new Error('HTTP should not be called')
      },
      resolveTxt: async () => [['agw-app-verify=abc']],
    })

    await expect(
      verifyAppOwnership(
        {
          appUrl: 'https://example.com/app',
          token: 'agw-app-verify=abc',
        },
        dependencies,
      ),
    ).resolves.toBe(true)
    expect(requests).toBe(0)
  })

  it('pins a public address and verifies the well-known response', async () => {
    const requested: Array<string> = []
    const dependencies = fakeDependencies({
      requestBody: async (url, address) => {
        requested.push(`${url.toString()}@${address.address}`)
        return {
          body: 'agw-app-verify=abc',
          location: null,
          status: 200,
        }
      },
    })

    await expect(
      verifyAppOwnership(
        {
          appUrl: 'https://example.com/app',
          token: 'agw-app-verify=abc',
        },
        dependencies,
      ),
    ).resolves.toBe(true)
    expect(requested).toEqual([
      'https://example.com/.well-known/ai-gateway-app-verification.txt@8.8.8.8',
    ])
  })

  it('rejects mixed public/private DNS answers before a request', async () => {
    let requests = 0
    const dependencies = fakeDependencies({
      lookupAddresses: async () => [
        { address: '8.8.8.8', family: 4 },
        { address: '127.0.0.1', family: 4 },
      ],
      requestBody: async () => {
        requests += 1
        return { body: 'agw-app-verify=abc', location: null, status: 200 }
      },
    })

    await expect(
      verifyAppOwnership(
        {
          appUrl: 'https://example.com/app',
          token: 'agw-app-verify=abc',
        },
        dependencies,
      ),
    ).resolves.toBe(false)
    expect(requests).toBe(0)
  })

  it('does not follow a redirect to another origin', async () => {
    let requests = 0
    const dependencies = fakeDependencies({
      requestBody: async () => {
        requests += 1
        return {
          body: '',
          location: 'https://attacker.example/token',
          status: 302,
        }
      },
    })

    await expect(
      verifyAppOwnership(
        {
          appUrl: 'https://example.com/app',
          token: 'agw-app-verify=abc',
        },
        dependencies,
      ),
    ).resolves.toBe(false)
    expect(requests).toBe(1)
  })
})

function fakeDependencies(
  overrides: Partial<AppVerificationDependencies> = {},
): AppVerificationDependencies {
  return {
    lookupAddresses: async () => [{ address: '8.8.8.8', family: 4 }],
    requestBody: async () => ({ body: '', location: null, status: 404 }),
    resolveTxt: async () => [],
    ...overrides,
  }
}
