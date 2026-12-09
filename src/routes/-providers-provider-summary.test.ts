import { describe, expect, it } from 'vitest'

import {
  findGatewayModelByPath,
  listGatewayModelEndpointRows,
  type GatewayModelEndpoint,
} from '#/lib/ai/model-endpoints'
import { summarizeProviderEndpoints } from '#/routes/providers_.$provider'

function endpointFixture(
  overrides: Partial<GatewayModelEndpoint> = {},
): GatewayModelEndpoint {
  const model = findGatewayModelByPath('openai', 'gpt-4.1-mini')
  if (!model) {
    throw new Error('Expected the OpenAI fixture model to exist')
  }

  const endpoint = listGatewayModelEndpointRows(model)[0]
  if (!endpoint) {
    throw new Error('Expected the OpenAI fixture endpoint to exist')
  }

  return {
    ...endpoint,
    ...overrides,
  }
}

describe('provider endpoint summary', () => {
  it('keeps a configured no-sample route out of observed availability and latency', () => {
    const summary = summarizeProviderEndpoints([
      endpointFixture({
        latency_last_30m: {
          p50: 0.01,
          p75: 0.02,
          p90: 0.03,
          p99: 0.04,
        },
        status: 0,
        telemetry_status: 'sample_insufficient',
      }),
    ])

    expect(summary).toMatchObject({
      bestLatencyP50: null,
      configured: 1,
      observedAvailable: 0,
      observedUnavailable: 0,
      sampleInsufficient: 1,
      total: 1,
    })
  })

  it('derives observed availability and best latency only from observed routes', () => {
    const summary = summarizeProviderEndpoints([
      endpointFixture({
        id: 'configured-no-sample',
        latency_last_30m: {
          p50: 0.01,
          p75: 0.02,
          p90: 0.03,
          p99: 0.04,
        },
        status: 0,
        telemetry_status: 'sample_insufficient',
      }),
      endpointFixture({
        id: 'observed-available',
        latency_last_30m: {
          p50: 0.8,
          p75: 1,
          p90: 1.2,
          p99: 1.5,
        },
        status: 0,
        telemetry_status: 'observed',
      }),
      endpointFixture({
        id: 'observed-unavailable',
        latency_last_30m: {
          p50: 0.2,
          p75: 0.3,
          p90: 0.4,
          p99: 0.5,
        },
        status: -1,
        telemetry_status: 'observed',
      }),
    ])

    expect(summary).toMatchObject({
      bestLatencyP50: 0.8,
      configured: 2,
      observedAvailable: 1,
      observedUnavailable: 1,
      sampleInsufficient: 1,
      total: 3,
    })
  })
})
