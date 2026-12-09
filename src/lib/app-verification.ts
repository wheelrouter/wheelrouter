import { lookup, resolveTxt } from 'node:dns/promises'
import { request as httpsRequest } from 'node:https'
import { BlockList, isIP, type LookupFunction } from 'node:net'

export const APP_VERIFICATION_TIMEOUT_MS = 5_000
export const APP_VERIFICATION_DNS_PREFIX = '_ai-gateway'
export const APP_VERIFICATION_MAX_BODY_BYTES = 65_536
export const APP_VERIFICATION_MAX_REDIRECTS = 3

type VerificationAddress = {
  address: string
  family: 4 | 6
}

type VerificationHttpResponse = {
  body: string
  location: string | null
  status: number
}

export type AppVerificationDependencies = {
  lookupAddresses: (hostname: string) => Promise<Array<VerificationAddress>>
  requestBody: (
    url: URL,
    address: VerificationAddress,
  ) => Promise<VerificationHttpResponse>
  resolveTxt: (hostname: string) => Promise<Array<Array<string>>>
}

const blockedAddresses = createBlockedAddressLists()

const defaultDependencies: AppVerificationDependencies = {
  lookupAddresses: async (hostname) =>
    (await lookup(hostname, { all: true, verbatim: true })) as Array<VerificationAddress>,
  requestBody: requestVerificationBody,
  resolveTxt,
}

export async function verifyAppOwnership(
  input: { appUrl: string; token: string },
  dependencies: AppVerificationDependencies = defaultDependencies,
) {
  const appUrl = parseAppVerificationUrl(input.appUrl)

  if (!appUrl) {
    return false
  }

  const initialAddresses = await resolvePublicAddresses(
    appUrl.hostname,
    dependencies,
  )

  if (!initialAddresses) {
    return false
  }

  try {
    const records = await dependencies.resolveTxt(
      getDeveloperAppVerificationTxtRecord(appUrl.toString()),
    )

    if (doesVerificationTxtContainToken(records, input.token)) {
      return true
    }
  } catch {
    // DNS ownership is optional. A safely fetched verification file may still prove it.
  }

  for (const candidate of getDeveloperAppVerificationUrls(appUrl.toString())) {
    if (
      await verifyAppOwnershipAtUrl(
        new URL(candidate),
        appUrl.origin,
        input.token,
        dependencies,
      )
    ) {
      return true
    }
  }

  return false
}

export function getDeveloperAppVerificationTxtRecord(appUrl: string) {
  const url = new URL(appUrl)
  return `${APP_VERIFICATION_DNS_PREFIX}.${url.hostname}`
}

export function getDeveloperAppVerificationUrls(appUrl: string) {
  const url = new URL(appUrl)
  const origin = url.origin

  return [`${origin}/.well-known/ai-gateway-app-verification.txt`]
}

export function doesVerificationBodyContainToken(body: string, token: string) {
  return body.includes(token)
}

export function doesVerificationTxtContainToken(
  records: Array<Array<string>>,
  token: string,
) {
  return records.some((record) => record.join('').trim() === token)
}

export function parseAppVerificationUrl(input: string) {
  try {
    const url = new URL(input)

    if (
      url.protocol !== 'https:' ||
      (url.port && url.port !== '443') ||
      url.username ||
      url.password ||
      isLocalHostname(url.hostname)
    ) {
      return null
    }

    url.search = ''
    url.hash = ''
    return url
  } catch {
    return null
  }
}

export function isPublicAppVerificationAddress(address: string) {
  const normalized = address.replace(/^\[|\]$/g, '').toLowerCase()
  const family = isIP(normalized)

  if (family === 0 || normalized.includes('%')) {
    return false
  }

  return !(family === 4 ? blockedAddresses.ipv4 : blockedAddresses.ipv6).check(
    normalized,
    family === 4 ? 'ipv4' : 'ipv6',
  )
}

async function verifyAppOwnershipAtUrl(
  initialUrl: URL,
  expectedOrigin: string,
  token: string,
  dependencies: AppVerificationDependencies,
) {
  let currentUrl = initialUrl

  for (let redirect = 0; redirect <= APP_VERIFICATION_MAX_REDIRECTS; redirect += 1) {
    const safeUrl = parseAppVerificationUrl(currentUrl.toString())

    if (!safeUrl || safeUrl.origin !== expectedOrigin) {
      return false
    }

    const addresses = await resolvePublicAddresses(
      safeUrl.hostname,
      dependencies,
    )

    if (!addresses) {
      return false
    }

    let response: VerificationHttpResponse

    try {
      response = await dependencies.requestBody(safeUrl, addresses[0])
    } catch {
      return false
    }

    if (response.status >= 300 && response.status < 400) {
      if (!response.location || redirect === APP_VERIFICATION_MAX_REDIRECTS) {
        return false
      }

      currentUrl = new URL(response.location, safeUrl)
      continue
    }

    return (
      response.status >= 200 &&
      response.status < 300 &&
      doesVerificationBodyContainToken(response.body, token)
    )
  }

  return false
}

async function resolvePublicAddresses(
  hostname: string,
  dependencies: AppVerificationDependencies,
) {
  const normalizedHostname = hostname.replace(/^\[|\]$/g, '')

  if (isIP(normalizedHostname)) {
    return isPublicAppVerificationAddress(normalizedHostname)
      ? [{ address: normalizedHostname, family: isIP(normalizedHostname) as 4 | 6 }]
      : null
  }

  try {
    const addresses = await dependencies.lookupAddresses(normalizedHostname)

    return addresses.length > 0 &&
      addresses.every((entry) => isPublicAppVerificationAddress(entry.address))
      ? addresses
      : null
  } catch {
    return null
  }
}

function requestVerificationBody(
  url: URL,
  address: VerificationAddress,
): Promise<VerificationHttpResponse> {
  return new Promise((resolve, reject) => {
    const controller = new AbortController()
    const timeout = setTimeout(
      () => controller.abort(),
      APP_VERIFICATION_TIMEOUT_MS,
    )
    const pinnedLookup: LookupFunction = (_hostname, _options, callback) => {
      callback(null, address.address, address.family)
    }
    const request = httpsRequest(
      url,
      {
        family: address.family,
        headers: {
          accept: 'text/plain,text/html;q=0.8',
          'user-agent': 'AI-Gateway-App-Verification/1.0',
        },
        lookup: pinnedLookup,
        method: 'GET',
        signal: controller.signal,
      },
      (response) => {
        const chunks: Array<Buffer> = []
        let bytes = 0

        response.on('data', (chunk: Buffer) => {
          bytes += chunk.length

          if (bytes > APP_VERIFICATION_MAX_BODY_BYTES) {
            request.destroy(new Error('App verification response is too large.'))
            return
          }

          chunks.push(chunk)
        })
        response.on('end', () => {
          clearTimeout(timeout)
          resolve({
            body: Buffer.concat(chunks).toString('utf8'),
            location:
              typeof response.headers.location === 'string'
                ? response.headers.location
                : null,
            status: response.statusCode ?? 0,
          })
        })
      },
    )

    request.on('error', (error) => {
      clearTimeout(timeout)
      reject(error)
    })
    request.end()
  })
}

function isLocalHostname(hostname: string) {
  const normalized = hostname.replace(/^\[|\]$/g, '').toLowerCase()
  return (
    normalized === 'localhost' ||
    normalized.endsWith('.localhost') ||
    normalized.endsWith('.local') ||
    normalized.endsWith('.internal')
  )
}

function createBlockedAddressLists() {
  const ipv4 = new BlockList()
  const ipv6 = new BlockList()

  for (const [network, prefix] of [
    ['0.0.0.0', 8],
    ['10.0.0.0', 8],
    ['100.64.0.0', 10],
    ['127.0.0.0', 8],
    ['169.254.0.0', 16],
    ['172.16.0.0', 12],
    ['192.0.0.0', 24],
    ['192.0.2.0', 24],
    ['192.168.0.0', 16],
    ['198.18.0.0', 15],
    ['198.51.100.0', 24],
    ['203.0.113.0', 24],
    ['224.0.0.0', 4],
    ['240.0.0.0', 4],
  ] as const) {
    ipv4.addSubnet(network, prefix, 'ipv4')
  }

  for (const [network, prefix] of [
    ['::', 128],
    ['::1', 128],
    ['::ffff:0:0', 96],
    ['100::', 64],
    ['2001:db8::', 32],
    ['fc00::', 7],
    ['fe80::', 10],
    ['ff00::', 8],
  ] as const) {
    ipv6.addSubnet(network, prefix, 'ipv6')
  }

  return { ipv4, ipv6 }
}
