import type { ProviderChannelDispatchHealthResult } from '#/lib/provider-channel-dispatch-executor.server'
import {
  recordProviderChannelFailure,
  recordProviderChannelSuccess,
} from '#/lib/provider-channels.server'

const channelId = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/

/**
 * Persists only validated, fixed dispatch health outcomes. Invalid input and
 * storage failures are advisory no-ops so raw error details cannot cross this
 * boundary.
 */
export async function recordProviderChannelDispatchHealth(
  input: unknown,
): Promise<void> {
  const result = readDispatchHealthResult(input)
  if (!result) return

  try {
    if (result.code === 'dispatch_succeeded') {
      await recordProviderChannelSuccess(result.channelId)
    } else {
      await recordProviderChannelFailure(result.channelId)
    }
  } catch {
    // Health persistence must not replace a provider response or expose
    // storage details to the dispatch path.
  }
}

function readDispatchHealthResult(
  input: unknown,
): ProviderChannelDispatchHealthResult | null {
  if (!input || typeof input !== 'object') return null

  try {
    const channelIdDescriptor = Object.getOwnPropertyDescriptor(input, 'channelId')
    const codeDescriptor = Object.getOwnPropertyDescriptor(input, 'code')
    const healthyDescriptor = Object.getOwnPropertyDescriptor(input, 'healthy')
    if (
      !channelIdDescriptor || !('value' in channelIdDescriptor) ||
      !codeDescriptor || !('value' in codeDescriptor) ||
      !healthyDescriptor || !('value' in healthyDescriptor)
    ) return null

    const candidateChannelId = channelIdDescriptor.value
    const code = codeDescriptor.value
    const healthy = healthyDescriptor.value
    if (
      typeof candidateChannelId !== 'string' ||
      !channelId.test(candidateChannelId) ||
      !(
        (code === 'dispatch_succeeded' && healthy === true) ||
        (code === 'dispatch_failed' && healthy === false)
      )
    ) return null

    return Object.freeze({ channelId: candidateChannelId, code, healthy })
  } catch {
    return null
  }
}
