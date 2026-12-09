import type { ProviderId } from '#/lib/ai/models'
import type { RequiredProviderCapabilities } from '#/lib/ai/provider-capability-policy'

export type ProviderChannelStatus = 'enabled' | 'degraded' | 'disabled'

export type ProviderChannelCandidate = {
  id: string
  provider: ProviderId
  name: string
  status: ProviderChannelStatus
  routingGroup: string
  priority: number
  weight: number
  supportedModels: Array<string>
  failureCount: number
  features: {
    streaming: boolean
    structuredOutputs: boolean
    tools: boolean
  }
}

export type ProviderChannelSelectionInput = {
  allowedProviders?: readonly ProviderId[]
  channels: Array<ProviderChannelCandidate>
  model: string
  providerOrder?: readonly ProviderId[]
  requestSeed?: string
  required: RequiredProviderCapabilities
  routingGroup?: string
}

export function selectProviderChannels(input: ProviderChannelSelectionInput) {
  const routingGroup = input.routingGroup ?? 'default'
  if (!isValidSelectionInput(input, routingGroup)) return []

  const providerRank = buildProviderRank(input.providerOrder ?? [])
  const weightedScores = input.requestSeed === undefined
    ? null
    : new Map(input.channels.map(channel => [
        channel.id,
        weightedRotationScore(input.requestSeed!, channel),
      ]))

  return input.channels
    .filter((channel) => isSelectableChannel(channel, input.model, routingGroup))
    .filter((channel) =>
      input.allowedProviders === undefined ||
      input.allowedProviders.includes(channel.provider),
    )
    .filter((channel) =>
      supportsRequiredChannelCapabilities(channel, input.required),
    )
    .sort((left, right) => {
      const providerDelta =
        readRank(providerRank, left.provider) - readRank(providerRank, right.provider)

      if (providerDelta !== 0) {
        return providerDelta
      }

      const priorityDelta = left.priority - right.priority

      if (priorityDelta !== 0) {
        return priorityDelta
      }

      const failureDelta = left.failureCount - right.failureCount

      if (failureDelta !== 0) {
        return failureDelta
      }

      const statusDelta = readStatusRank(left.status) - readStatusRank(right.status)

      if (statusDelta !== 0) {
        return statusDelta
      }

      if (weightedScores) {
        const leftScore = weightedScores.get(left.id)!
        const rightScore = weightedScores.get(right.id)!

        if (leftScore !== rightScore) {
          if (!Number.isFinite(leftScore)) return 1
          if (!Number.isFinite(rightScore)) return -1
          return leftScore - rightScore
        }

        return left.id.localeCompare(right.id)
      }

      return right.weight - left.weight
    })
}

function isValidSelectionInput(
  input: ProviderChannelSelectionInput,
  routingGroup: string,
) {
  if (!isValidModelId(input.model) || !isValidRoutingGroup(routingGroup)) {
    return false
  }
  if (
    input.allowedProviders !== undefined &&
    (input.allowedProviders.length === 0 ||
      input.allowedProviders.some((provider) => !isValidProviderId(provider)))
  ) return false

  const ids = new Set<string>()
  for (const channel of input.channels) {
    if (
      !isValidChannelId(channel.id) ||
      ids.has(channel.id) ||
      !isValidRoutingGroup(channel.routingGroup) ||
      !isNonNegativeInteger(channel.priority) ||
      !isNonNegativeInteger(channel.weight) ||
      !isNonNegativeInteger(channel.failureCount) ||
      channel.supportedModels.some(model => !isValidModelId(model))
    ) {
      return false
    }
    ids.add(channel.id)
  }

  return true
}

function isValidProviderId(value: string) {
  return /^[a-z][a-z0-9-]{0,79}$/.test(value)
}

function isSelectableChannel(
  channel: ProviderChannelCandidate,
  model: string,
  routingGroup: string,
) {
  if (channel.status === 'disabled' || channel.routingGroup !== routingGroup) {
    return false
  }

  return (
    channel.supportedModels.length === 0 ||
    channel.supportedModels.includes(model)
  )
}

function supportsRequiredChannelCapabilities(
  channel: ProviderChannelCandidate,
  required: RequiredProviderCapabilities,
) {
  return (
    (!required.stream || channel.features.streaming) &&
    (!required.json || channel.features.structuredOutputs) &&
    (!required.tools || channel.features.tools)
  )
}

function buildProviderRank(providerOrder: readonly ProviderId[]) {
  return new Map(providerOrder.map((provider, index) => [provider, index]))
}

function readRank(providerRank: Map<ProviderId, number>, provider: ProviderId) {
  return providerRank.get(provider) ?? Number.MAX_SAFE_INTEGER
}

function readStatusRank(status: ProviderChannelStatus) {
  return status === 'enabled' ? 0 : 1
}

function weightedRotationScore(
  seed: string,
  channel: ProviderChannelCandidate,
) {
  if (channel.weight === 0) return Number.POSITIVE_INFINITY
  const unit = (stableHash(`${seed}\0${channel.id}`) + 1) / 4_294_967_297
  return -Math.log(unit) / channel.weight
}

function stableHash(value: string) {
  let hash = 2_166_136_261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16_777_619)
  }
  return hash >>> 0
}

function isNonNegativeInteger(value: number) {
  return Number.isSafeInteger(value) && value >= 0
}

function isValidChannelId(value: string) {
  return /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value)
}

function isValidRoutingGroup(value: string) {
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value)
}

function isValidModelId(value: string) {
  return /^[A-Za-z0-9][A-Za-z0-9._~:/-]{0,199}$/.test(value)
}
