import {
  GatewayCliConfigError,
  type GatewayCliConfigErrorCode,
  readGatewayCliConfig,
} from './gateway-cli-config'

type GatewayCliDoctorEnvironment = Readonly<{
  AI_GATEWAY_BASE_URL?: string
  AI_GATEWAY_API_KEY?: string
}>

export type GatewayCliDoctorResult = Readonly<{
  object: 'gateway_cli_diagnostics'
  ready: boolean
  base_url_configured: boolean
  api_key_configured: boolean
  transport: 'https' | 'loopback_http' | 'unknown'
  api_version_path: '/v1' | null
  blocker: GatewayCliConfigErrorCode | null
  network_requests: 0
}>

const VALIDATION_API_KEY = 'gateway-cli-doctor-validation-key'

export function inspectGatewayCliDoctor(
  environment: GatewayCliDoctorEnvironment,
): GatewayCliDoctorResult {
  const rawBaseUrl = environment.AI_GATEWAY_BASE_URL
  const rawApiKey = environment.AI_GATEWAY_API_KEY
  const baseUrlConfigured = isConfigured(rawBaseUrl)
  const apiKeyConfigured = isConfigured(rawApiKey)

  let transport: GatewayCliDoctorResult['transport'] = 'unknown'
  let apiVersionPath: GatewayCliDoctorResult['api_version_path'] = null

  try {
    const baseConfig = readGatewayCliConfig({
      AI_GATEWAY_BASE_URL: rawBaseUrl,
      AI_GATEWAY_API_KEY: VALIDATION_API_KEY,
    })
    const parsedBaseUrl = new URL(baseConfig.baseUrl)
    transport = parsedBaseUrl.protocol === 'http:' ? 'loopback_http' : 'https'
    apiVersionPath = '/v1'
  } catch (error) {
    return freezeResult({
      ready: false,
      baseUrlConfigured,
      apiKeyConfigured,
      transport,
      apiVersionPath,
      blocker: configErrorCode(error),
    })
  }

  try {
    readGatewayCliConfig({
      AI_GATEWAY_BASE_URL: rawBaseUrl,
      AI_GATEWAY_API_KEY: rawApiKey,
    })
  } catch (error) {
    return freezeResult({
      ready: false,
      baseUrlConfigured,
      apiKeyConfigured,
      transport,
      apiVersionPath,
      blocker: configErrorCode(error),
    })
  }

  return freezeResult({
    ready: true,
    baseUrlConfigured,
    apiKeyConfigured,
    transport,
    apiVersionPath,
    blocker: null,
  })
}

function configErrorCode(error: unknown): GatewayCliConfigErrorCode {
  return error instanceof GatewayCliConfigError
    ? error.code
    : 'base_url_invalid'
}

function isConfigured(value: string | undefined): boolean {
  return (value?.trim() ?? '') !== ''
}

function freezeResult(input: {
  ready: boolean
  baseUrlConfigured: boolean
  apiKeyConfigured: boolean
  transport: GatewayCliDoctorResult['transport']
  apiVersionPath: GatewayCliDoctorResult['api_version_path']
  blocker: GatewayCliDoctorResult['blocker']
}): GatewayCliDoctorResult {
  return Object.freeze({
    object: 'gateway_cli_diagnostics',
    ready: input.ready,
    base_url_configured: input.baseUrlConfigured,
    api_key_configured: input.apiKeyConfigured,
    transport: input.transport,
    api_version_path: input.apiVersionPath,
    blocker: input.blocker,
    network_requests: 0,
  })
}
