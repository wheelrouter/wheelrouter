import type { ModelRoute, ProviderId } from '#/lib/ai/models'
import { gatewayProviders } from '#/lib/ai/providers.ts'

export type RequiredProviderCapabilities = {
  json: boolean
  stream: boolean
  tools: boolean
}

export function readRequiredProviderCapabilities(
  body: Record<string, unknown>,
  options: {
    requireParameters?: boolean
  } = {},
) {
  return {
    json: options.requireParameters === true && requiresJsonResponse(body.response_format),
    stream: body.stream === true,
    tools:
      Array.isArray(body.tools) ||
      typeof body.tool_choice !== 'undefined' ||
      typeof body.toolChoice !== 'undefined',
  } satisfies RequiredProviderCapabilities
}

export function supportsRequiredProviderCapabilities(
  route: ModelRoute,
  required: RequiredProviderCapabilities,
) {
  const provider = findProviderCapabilities(route.provider)

  if (!provider) {
    return false
  }

  // Provider capability checks belong in one policy layer. This follows the
  // gateway/channel separation pattern used by mature API gateways, without
  // tying route selection to a single provider implementation file.
  return (
    (!required.stream || provider.features.streaming) &&
    (!required.tools || provider.features.tools) &&
    (!required.json || provider.features.structuredOutputs)
  )
}

function findProviderCapabilities(providerId: ProviderId) {
  return gatewayProviders.find((provider) => provider.id === providerId) ?? null
}

function requiresJsonResponse(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return false
  }

  const type = (input as Record<string, unknown>).type

  return type === 'json_object' || type === 'json_schema'
}
